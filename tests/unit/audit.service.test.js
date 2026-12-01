'use strict';
jest.mock('../../src/repositories/domain-audit.repository',()=>({insert:jest.fn()}));
jest.mock('../../src/utils/logger',()=>({error:jest.fn()}));
const audit=require('../../src/services/domain-audit.service');
const repository=require('../../src/repositories/domain-audit.repository');
const logger=require('../../src/utils/logger');
const catalog=require('../../docs/auditoria/catalogo-eventos.v1.json');
const runtime=require('../../src/audit/catalog.json');
const {randomUUID}=require('node:crypto');
beforeEach(()=>jest.clearAllMocks());
test('allowlists de execução refletem catálogo versionado',()=>{
  expect(runtime.events).toEqual(catalog.events.map(({event,domain,operation})=>({event,domain,operation})));
  for(const [domain,policy] of Object.entries(runtime.domains)){
    expect(policy.valueFields).toEqual(catalog.domains[domain].valueFields);
    expect(policy.changedOnlyFields).toEqual(catalog.domains[domain].changedOnlyFields);
  }
});
test.each(runtime.events)('roteia $event para $domain sem nomes SQL de HTTP',spec=>{
  const event=audit.normalize({event:spec.event});
  expect(event.domain).toBe(spec.domain);expect(event.operation).toBe(spec.operation);expect(event.reason).toBe('Operacao concluida');
});
test.each([
  {event:'tb_log; DROP TABLE tb_usuario'}, {event:'DESCONHECIDO'}, {event:'HOTEL_ALTERADO',domain:'USUARIO'},
  {event:'HOTEL_ALTERADO',operation:'SELECT'}, {event:'HOTEL_ALTERADO',result:'OK'},
  {event:'HOTEL_ALTERADO',origin:'BROWSER'}, {event:'HOTEL_ALTERADO',actorProfile:'CPF 123'},
  {event:'HOTEL_ALTERADO',eventId:'token'}, {event:'HOTEL_ALTERADO',requestId:'JWT'},
  {event:'HOTEL_ALTERADO',operationId:'senha'}, {event:'HOTEL_ALTERADO',entityId:'1 OR 1=1'},
  {event:'HOTEL_ALTERADO',actorId:'-1'}, {event:'HOTEL_ALTERADO',subjectId:'18446744073709551616'},
  {event:'HOTEL_ALTERADO',occurredAt:'2026-01-01T00:00:00-03:00'}, {event:'HOTEL_ALTERADO',occurredAt:'jwt'}
])('recusa contrato inválido sem tentar gravar %#',async event=>{
  await expect(audit.record(event,{})).rejects.toMatchObject({code:'AUDIT_CONTRACT_INVALID'});
  expect(repository.insert).not.toHaveBeenCalled();
});
test('sanitiza CPF, senha, hash, JWT, tokens e conteúdo integral até dentro de campos textuais permitidos',()=>{
  const secret='CPF 52998224725 senha secreta hash bcrypt JWT eyJhbGciOiJ token ABC mensagem integral';
  for(const domain of Object.keys(runtime.domains)){
    const input=Object.fromEntries(catalog.fieldsPolicy.forbidden.map(field=>[field,{before:secret,after:secret}]));
    for(const field of runtime.domains[domain].changedOnlyFields) input[field]={before:secret,after:secret};
    const event=audit.normalize({event:runtime.events.find(e=>e.domain===domain).event,reason:secret,safeChanges:input});
    expect(JSON.stringify(event)).not.toMatch(/52998224725|eyJhbGciOiJ|bcrypt|mensagem integral|secreta/);
    for(const value of Object.values(event.safeChanges))expect(value).toEqual({changed:true});
  }
});
test.each([
 ['HOTEL',{status:{after:'CPF 52998224725'}}],['HOTEL',{classificacao:{after:'eyJhbGciOiJ'}}],
 ['QUARTO',{id_hotel:{after:'1; DROP'}}],['RESERVA',{checkin:{after:'JWT'}}],['HOTEL',{status:'ATIVO'}]
])('recusa valor fora da allowlist mesmo em campo permitido %s', (domain,changes)=>{
  expect(()=>audit.sanitizeChanges(domain,changes)).toThrow('Contrato de auditoria invalido');
});
test('preserva somente enum, número, ID interno, data e marcadores permitidos',()=>{
  expect(audit.sanitizeChanges('RESERVA',{checkin:{after:'2099-01-01'},valor_total:{after:'10.25'},observacoes:{after:'CPF 52998224725'}}))
    .toEqual({checkin:{after:'2099-01-01'},observacoes:{changed:true},valor_total:{after:10.25}});
});
test('falha de auditoria é propagada e log operacional contém apenas identificadores',async()=>{
  const eventId=randomUUID(),requestId=randomUUID();
  repository.insert.mockRejectedValueOnce(new Error('CPF 52998224725'));
  await expect(audit.record({event:'HOTEL_CADASTRADO',entityId:'1',eventId,requestId},{})).rejects.toThrow();
  expect(logger.error).toHaveBeenCalledWith('audit_database_failed',{event_id:eventId,request_id:requestId});
});
test.each(['2026-02-31T10:00:00Z','2026-13-01T10:00:00Z','0001-01-01T00:00:00Z'])('recusa timestamp impossível %s',occurredAt=>{
  expect(()=>audit.normalize({event:'HOTEL_ALTERADO',occurredAt})).toThrow('Contrato de auditoria invalido');
});
test('sucesso crítico sem identidade não é gravado',async()=>{
  await expect(audit.record({event:'HOTEL_CADASTRADO'},{})).rejects.toMatchObject({code:'AUDIT_CONTRACT_INVALID'});
  expect(repository.insert).not.toHaveBeenCalled();
});
test('falha independente não entra na transação que ainda pode sofrer rollback',async()=>{
  const context=require('../../src/audit/context');
  await expect(context.transactions.run({},()=>audit.independent({event:'REQUISICAO_RECUSADA',result:'FALHA'}))).rejects.toThrow('aguardar o rollback');
});
