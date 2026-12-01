'use strict';
const {randomUUID}=require('node:crypto');
const context=require('../../src/audit/context');
const repo=require('../../src/repositories/domain-audit.repository');
const event={domain:'HOTEL',event:'HOTEL_ALTERADO',operation:'UPDATE',entityId:'1',actorId:'2',actorProfile:'ADMIN',subjectId:null,hotelId:'1',
  eventId:randomUUID(),requestId:randomUUID(),operationId:randomUUID(),result:'SUCESSO',reason:'Operacao concluida',origin:'API',occurredAt:'2026-12-01 10:00:00',safeChanges:{status:{before:'ATIVO',after:'INATIVO'}},metadata:{}};
function connection(overrides={}) {
  const saved={evento:event.event,resultado:event.result,entidade_id_original:'1',actor_id_original:'2',actor_profile:'ADMIN',subject_id_original:null,
    hotel_id_original:'1',origem:'API',motivo:event.reason,diff:JSON.stringify(event.safeChanges),...overrides};
  return {execute:jest.fn(async sql=>sql.includes('FROM tb_audit_control')?[[{schema_version:4,write_mode:'DOMAIN_ONLY',legacy_readonly:0}]]:
    sql.includes('SELECT evento')?[[saved]]:sql.startsWith('SELECT')?[[{id:1}]]:[{affectedRows:1}])};
}
test('exige conexão transacional ativa e domínio fixo',async()=>{
  await expect(repo.insert(event,{})).rejects.toThrow('transacao ativa');
  const tx=connection();await expect(context.transactions.run(tx,()=>repo.insert({...event,domain:'tb_log; DROP'},tx))).rejects.toThrow('Dominio');
});
test('grava com placeholders e aceita replay de mesmos fatos',async()=>{
  const tx=connection();const result=await context.transactions.run(tx,()=>repo.insert(event,tx));
  expect(result).toEqual({domain:'HOTEL',eventId:event.eventId});
  const [sql,params]=tx.execute.mock.calls.find(([sql])=>sql.startsWith('INSERT'));
  expect(sql).toContain('INSERT INTO tb_log_hotel');expect(sql).toContain('ON DUPLICATE KEY');expect(params).toContain(event.eventId);
});
test.each([{actor_profile:'CLIENTE'},{hotel_id_original:'99'},{subject_id_original:'3'},{origem:'WORKER'},{diff:'{}'}])('recusa replay com mudança semântica %j',async override=>{
  const tx=connection(override);await expect(context.transactions.run(tx,()=>repo.insert(event,tx))).rejects.toMatchObject({code:'AUDIT_EVENT_CONFLICT'});
});
test('ID original sobrevive quando referência viva não existe',async()=>{
  const tx=connection();const execute=tx.execute;
  tx.execute=jest.fn(async(sql,...args)=>sql.startsWith('SELECT')&&!sql.includes('SELECT evento')&&!sql.includes('FROM tb_audit_control')?[[]]:execute(sql,...args));
  await context.transactions.run(tx,()=>repo.insert(event,tx));
  const [,values]=tx.execute.mock.calls.find(([sql])=>sql.startsWith('INSERT'));
  expect(values[0]).toBeNull();expect(values[1]).toBeNull();expect(values).toContain('1');expect(values).toContain('2');
});
