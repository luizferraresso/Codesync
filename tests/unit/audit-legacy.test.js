'use strict';
const {randomUUID}=require('node:crypto');
const {classify}=require('../../src/audit/legacy-map');
const {analyze,plan}=require('../../src/audit/grants');
const base={id_log:'1',event_id:randomUUID(),evento:null,request_id:null,operation_id:null,acao:'HOTEIS_PATCH',entidade:'HOTEIS',operacao:'PATCH',
  id_registro:'7',resultado:'SUCESSO',origem:'API',id_usuario:'2',actor_id_original:null,perfil:'ADMIN',ocorrido_em:null,data_hora:'2018-06-02 12:30:00',motivo:'CPF 52998224725 JWT eyJhbGciOiJ',diff:null};
test.each([
 ['HOTEIS_PATCH','HOTEIS','PATCH','HOTEL_ALTERADO'],['HOTEIS_DELETE','HOTEIS','DELETE','HOTEL_DESATIVADO'],
 ['QUARTOS_PATCH','QUARTOS','PATCH','QUARTO_ALTERADO'],['GUIAS_DELETE','GUIAS','DELETE','GUIA_DESATIVADO'],
 ['GUIA_REPROVACAO','GUIA','PATCH','GUIA_REPROVACAO'],['RESERVAS_PATCH','RESERVAS','PATCH','RESERVA_ALTERADA'],
 ['OCORRENCIAS_PATCH','OCORRENCIAS','PATCH','OCORRENCIA_ANALISADA'],['USUARIOS_PATCH','USUARIOS','PATCH','USUARIO_STATUS_ALTERADO']
])('legado reconhecido usa tupla exata %s', (acao,entidade,operacao,event)=>{
  const resolved=classify({...base,acao,entidade,operacao});expect(resolved.event.event).toBe(event);
  expect(resolved.event.reason).toBeNull();expect(resolved.event.safeChanges).toBeNull();expect(resolved.event.requestId).toBeNull();
  expect(resolved.event.occurredAt).toBe('2018-06-02 12:30:00');expect(resolved.event.origin).toBe('MIGRACAO');
});
test.each([
 [{acao:'UNKNOWN_POST',entidade:'UNKNOWN',operacao:'POST'},'UNKNOWN_PRODUCER'],
 [{event_id:'nao-uuid'},'INVALID_ID_OR_RESULT'],[{resultado:'OK'},'INVALID_ID_OR_RESULT'],
 [{acao:'VINCULO_GESTOR',operacao:'POST'},'LEGACY_BINDING_ID_UNRECOVERABLE'],
 [{id_registro:null},'ENTITY_ID_UNRECOVERABLE'],[{id_registro:'1 OR 1=1'},'INVALID_HISTORICAL_FACT'],
 [{data_hora:null},'TIMESTAMP_UNRECOVERABLE'],[{data_hora:'2018-02-31 12:30:00'},'INVALID_HISTORICAL_FACT']
])('legado irrecuperável permanece arquivado %#',(overrides,reason)=>{
  expect(classify({...base,...overrides})).toEqual({reason});
});
test('snapshot original do autor prevalece sobre FK já anulada',()=>{
  const resolved=classify({...base,id_usuario:null,actor_id_original:'2'});expect(resolved.event.actorId).toBe('2');
});
test('falha de produtor conhecido vai para segurança sem atribuir alvo de negócio ao usuário',()=>{
  const resolved=classify({...base,resultado:'NEGADO'});expect(resolved.event).toMatchObject({domain:'SEGURANCA',event:'REQUISICAO_RECUSADA',entityId:null,result:'NEGADO'});
  expect(JSON.stringify(resolved)).not.toMatch(/52998224725|eyJhbGciOiJ/);
});
test('autenticação não inventa sujeito; senha usa vínculo documentado do autor autenticado',()=>{
  const authentication=classify({...base,acao:'AUTENTICACAO',entidade:'AUTH',operacao:'POST',id_registro:null,id_usuario:null});
  expect(authentication.event).toMatchObject({event:'AUTENTICACAO',entityId:null,actorId:null});
  expect(classify({...base,acao:'ALTERACAO_SENHA',entidade:'AUTH',operacao:'PATCH'}).event.entityId).toBe('2');
});
test('cópia canônica preserva fatos e sanitiza diff sem copiar motivo livre',()=>{
  const native={...base,evento:'HOTEL_ALTERADO',acao:'HOTEL_ALTERADO',entidade:'HOTEL',operacao:'UPDATE',entidade_id_original:'7',
    actor_id_original:'2',actor_profile:'ADMIN',subject_id_original:null,hotel_id_original:'7',diff:{nome:{after:'CPF 52998224725'}},request_id:randomUUID(),operation_id:randomUUID()};
  const resolved=classify(native);expect(resolved.canonical).toBe(true);expect(resolved.event.safeChanges).toEqual({nome:{changed:true}});
  expect(resolved.event.reason).toBeNull();expect(resolved.event.requestId).toBe(native.request_id);expect(resolved.event.origin).toBe('API');
});
const grants=rights=>[{'Grants':`GRANT ${rights} ON \`hospedja\`.* TO \`app\`@\`%\``}];
test('plano concede por tabela antes de retirar escrita global do schema; tb_log recebe só leitura',()=>{
  const sql=plan({rows:grants('SELECT, INSERT, UPDATE, DELETE'),database:'hospedja',account:'app@%',tables:['tb_log','tb_hotel','tb_log_hotel']});
  expect(sql).toContain('GRANT INSERT, UPDATE, DELETE ON `hospedja`.`tb_hotel`');
  expect(sql).not.toContain('GRANT INSERT, UPDATE, DELETE ON `hospedja`.`tb_log`');
  expect(sql).toContain('GRANT SELECT ON `hospedja`.`tb_log`');
  expect(sql.indexOf('GRANT INSERT')).toBeLessThan(sql.indexOf('REVOKE INSERT'));
});
test.each([
 [{'Grants':'GRANT ALL PRIVILEGES ON *.* TO root'}],
 [{'Grants':'GRANT `role_app`@`%` TO `app`@`%`'}],
 [{'Grants':'GRANT SELECT, ALTER ON `hospedja`.* TO app'}]
])('não prepara revogação automaticamente com privilégio global, role ou DDL',(...rows)=>{
  expect(()=>plan({rows,database:'hospedja',account:'app@%',tables:['tb_log']})).toThrow('GRANTS_REQUIRE_MANUAL_REVIEW');
});
test('somente leitura considera os três níveis de privilégio e aceita USAGE',()=>{
  expect(analyze([{'Grants':'GRANT USAGE ON *.* TO app'},...grants('SELECT')],'hospedja')).toMatchObject({manualReview:false,schemaWrites:[],legacyWrites:[]});
  expect(analyze([{'Grants':'GRANT INSERT ON `hospedja`.`tb_log` TO app'}],'hospedja').legacyWrites).toEqual(['INSERT']);
});
test('identificadores não podem introduzir SQL no plano',()=>{
  expect(()=>analyze([],"hospedja; DROP")).toThrow('INVALID_DATABASE_IDENTIFIER');
  expect(()=>plan({rows:grants('SELECT'),database:'hospedja',account:"app'@%",tables:['tb_log']})).toThrow('INVALID_GRANT_TARGET');
});
