'use strict';
jest.mock('mysql2/promise',()=>({createPool:jest.fn()}));
const mysql=require('mysql2/promise');
const tx={query:jest.fn(),execute:jest.fn(),beginTransaction:jest.fn(),commit:jest.fn(),rollback:jest.fn(),release:jest.fn()};
const raw={getConnection:jest.fn(async()=>tx),execute:jest.fn(),query:jest.fn()};
mysql.createPool.mockReturnValue(raw);
const pool=require('../../src/config/database');
const context=require('../../src/audit/context');
const transaction=require('../../src/audit/transaction');
beforeEach(()=>jest.clearAllMocks());
test('unit of work compartilha conexão entre repositórios e impede commit de conexão emprestada',async()=>{
  await transaction.run(async actual=>{
    expect(actual).toBe(tx);
    await pool.execute('UPDATE negocio');await pool.query('SELECT negocio');
    const borrowed=await pool.getConnection();await borrowed.beginTransaction();await borrowed.commit();await borrowed.rollback();await borrowed.release();
    expect(tx.commit).not.toHaveBeenCalled();expect(tx.rollback).not.toHaveBeenCalled();expect(tx.release).not.toHaveBeenCalled();
  });
  expect(tx.execute).toHaveBeenCalledWith('UPDATE negocio');
  expect(raw.execute).not.toHaveBeenCalled();expect(raw.getConnection).toHaveBeenCalledTimes(1);
  expect(tx.beginTransaction).toHaveBeenCalledTimes(1);expect(tx.commit).toHaveBeenCalledTimes(1);expect(tx.release).toHaveBeenCalledTimes(1);
  expect(context.transactions.getStore()).toBeUndefined();
});
test('rollback e liberação acontecem antes de abrir transação independente da falha',async()=>{
  const order=[];
  tx.rollback.mockImplementation(async()=>{order.push('rollback');});tx.release.mockImplementation(()=>{order.push('release');});
  await expect(transaction.run(async()=>{throw new Error('falha');})).rejects.toThrow('falha');
  expect(context.transactions.getStore()).toBeUndefined();
  await transaction.run(async()=>{order.push('audit');});
  expect(order.slice(0,3)).toEqual(['rollback','release','audit']);expect(raw.getConnection).toHaveBeenCalledTimes(2);
});
test('transação aninhada compartilha unidade externa e não confirma prematuramente',async()=>{
  await transaction.run(async outer=>{
    await transaction.run(async inner=>expect(inner).toBe(outer));expect(tx.commit).not.toHaveBeenCalled();
  });expect(tx.commit).toHaveBeenCalledTimes(1);
});
test('contextos concorrentes não misturam autores nem identificadores',async()=>{
  const snapshots=await Promise.all([1,2].map(actor=>context.run({actor:{id_usuario:actor}},async()=>{
    await new Promise(resolve=>setImmediate(resolve));return {...context.get()};
  })));
  expect(snapshots.map(s=>s.actor.id_usuario)).toEqual([1,2]);expect(snapshots[0].requestId).not.toBe(snapshots[1].requestId);
});
test('falha aninhada capturada pelo chamador ainda impede commit externo',async()=>{
  const failure=new Error('auditoria aninhada falhou');
  await expect(transaction.run(async()=>{
    try {await transaction.run(async()=>{throw failure;});}catch{}
    return 'nao pode confirmar';
  })).rejects.toBe(failure);
  expect(tx.commit).not.toHaveBeenCalled();expect(tx.rollback).toHaveBeenCalledTimes(1);
});
