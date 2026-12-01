'use strict';
jest.mock('../../src/config/database',()=>({getConnection:jest.fn()}));
jest.mock('../../src/services/domain-audit.service',()=>({record:jest.fn(),independent:jest.fn(),id:value=>String(value)}));
const pool=require('../../src/config/database'),audit=require('../../src/services/domain-audit.service');
const context=require('../../src/audit/context'),{wrap,changes,snapshot}=require('../../src/audit/mutation');
let tx,order;
beforeEach(()=>{
  jest.resetAllMocks();order=[];
  tx={query:jest.fn(),execute:jest.fn(async()=>[[{id_hotel:'1',status:'ATIVO',nome:'Texto privado'}]]),
    beginTransaction:jest.fn(),commit:jest.fn(async()=>order.push('commit')),rollback:jest.fn(async()=>order.push('rollback')),release:jest.fn(()=>order.push('release'))};
  pool.getConnection.mockResolvedValue(tx);
  audit.record.mockImplementation(async(event,actual)=>{expect(actual).toBe(tx);expect(context.transactions.getStore()).toBe(tx);order.push('audit');});
  audit.independent.mockImplementation(async()=>{expect(context.transactions.getStore()).toBeUndefined();order.push('failure');});
});
test('sucesso é gravado antes do commit e nome textual é só um marcador',async()=>{
  const create=wrap(async()=>({id_hotel:'1'}),{event:'HOTEL_CADASTRADO',identify:result=>result.id_hotel});
  await create();expect(order).toEqual(['audit','commit','release']);
  expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({event:'HOTEL_CADASTRADO',entityId:'1',hotelId:'1',safeChanges:expect.objectContaining({nome:{changed:true}})}),tx);
  expect(JSON.stringify(audit.record.mock.calls)).not.toContain('Texto privado');expect(audit.independent).not.toHaveBeenCalled();
});
test('erro de gravação reverte e libera antes de registrar falha durável',async()=>{
  const failure=new Error('falha de auditoria');audit.record.mockRejectedValueOnce(failure);
  const update=wrap(async()=>({}),{event:'HOTEL_ALTERADO',beforeId:'1'});
  await expect(update()).rejects.toBe(failure);expect(order).toEqual(['rollback','release','failure']);
  expect(context.failed.has(failure)).toBe(true);expect(tx.commit).not.toHaveBeenCalled();
});
test('recusa guarda resultado NEGADO e não inventa diff de sucesso',async()=>{
  const error=Object.assign(new Error('nao autorizado'),{status:403,auditCode:'ACESSO_NEGADO'});
  const update=wrap(async()=>{throw error;},()=>({event:'HOTEL_ALTERADO',beforeId:'1'}));
  await expect(update()).rejects.toBe(error);
  expect(audit.independent).toHaveBeenCalledWith({event:'HOTEL_ALTERADO',entityId:'1',result:'NEGADO',reason:'ACESSO_NEGADO'});
  expect(audit.record).not.toHaveBeenCalled();
});
test('falha também na conexão independente retorna 503 sem sucesso',async()=>{
  audit.record.mockRejectedValueOnce(new Error('primeira falha'));audit.independent.mockRejectedValueOnce(new Error('indisponivel'));
  await expect(wrap(async()=>({}),{event:'HOTEL_ALTERADO',beforeId:'1'})()).rejects.toMatchObject({status:503,code:'AUDITORIA_INDISPONIVEL'});
  expect(tx.commit).not.toHaveBeenCalled();
});
test('ator, lookup de vínculo e evento adicional compartilham a mesma transação',async()=>{
  tx.execute.mockResolvedValue([[{id_admin_hotel:'3',id_hotel:'1',id_usuario:'2',ativo:1}]]);
  const additional=jest.fn(async(_result,actual)=>expect(actual).toBe(tx));
  const attach=wrap(async()=>({}),{event:'VINCULO_GESTOR',actor:{id_usuario:'10',tipo_usuario:'ADMIN'},subjectId:'2',
    resolveBefore:async actual=>{expect(actual).toBe(tx);return '3';},additional});
  await attach();expect(additional).toHaveBeenCalledTimes(1);
  expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({entityId:'3',hotelId:'1',subjectId:'2'}),tx);
});
test('login define autor do resultado e identidade de segurança',async()=>{
  const user={id_usuario:'2',tipo_usuario:'CLIENTE'};
  const login=wrap(async()=>({user}),{event:'AUTENTICACAO',identify:result=>result.user.id_usuario,actorFrom:result=>result.user});
  audit.record.mockImplementation(async()=>expect(context.get().actor).toBe(user));
  await login();expect(tx.commit).toHaveBeenCalledTimes(1);
});
test('sucesso sem identidade não confirma operação',async()=>{
  await expect(wrap(async()=>({}),{event:'HOTEL_CADASTRADO',identify:()=>null})()).rejects.toMatchObject({code:'AUDIT_CONTRACT_INVALID'});
  expect(tx.commit).not.toHaveBeenCalled();
});
test('diff usa fatos observados e não serializa texto',()=>{
  expect(changes('HOTEL',{status:'ATIVO',nome:'A'},{status:'INATIVO',nome:'B'})).toEqual({status:{before:'ATIVO',after:'INATIVO'},nome:{changed:true}});
  expect(changes('HOTEL',{status:'ATIVO'},null)).toEqual({status:{before:'ATIVO'}});
});
test('snapshot desconhecido não produz SQL; identidade ausente não é consultada',async()=>{
  await expect(snapshot('DESCONHECIDO','1',tx)).rejects.toThrow('Evento interno desconhecido');
  expect(await snapshot('HOTEL_ALTERADO',null,tx)).toBeNull();expect(tx.execute).not.toHaveBeenCalled();
});
