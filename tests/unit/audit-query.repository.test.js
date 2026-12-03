'use strict';
jest.mock('../../src/config/database',()=>({query:jest.fn()}));
const pool=require('../../src/config/database'),repo=require('../../src/repositories/audit-query.repository');
const admin={id_usuario:'2',tipo_usuario:'ADMIN'},manager={id_usuario:'3',tipo_usuario:'GESTOR_HOSPEDAGEM'};
const filters={from:'2026-12-01 00:00:00',to:'2026-12-02 00:00:00'};
beforeEach(()=>{jest.resetAllMocks();pool.query.mockResolvedValue([[]]);});
test('união é fixa, limita partições e define timeout no servidor e cliente',async()=>{
  await repo.list(admin,filters,null,31);const options=pool.query.mock.calls[0][0];
  expect(options.sql).toContain('UNION ALL');expect(options.sql).toContain('MAX_EXECUTION_TIME(2000)');expect(options.timeout).toBe(3000);
  expect(options.sql).toContain('FORCE INDEX (ix_la_hotel_result)');expect(options.sql).not.toContain('FROM tb_log l');
});
test('escopo do gestor aparece em toda partição e não contém domínio de segurança',async()=>{
  await repo.list(manager,{...filters,domain:'HOTEL',entityId:'99'},null,31);const {sql,values}=pool.query.mock.calls[0][0];
  expect(sql).toContain('scope.id_hotel=l.hotel_id_original');expect(sql).toContain('scope.ativo=1');expect(values).toContain('3');
  expect(values).toContain('99');expect(sql).not.toContain('tb_log_seguranca');
});
test('cursor composto usa só valores parametrizados',async()=>{
  await repo.list(admin,{...filters,domain:'HOTEL',result:'SUCESSO'},{time:'2026-12-01 10:00:00',domain:'QUARTO',eventId:'uuid'},31);
  const {sql,values}=pool.query.mock.calls[0][0];expect(sql).toContain('l.event_id<?');expect(values).toContain('QUARTO');expect(sql).not.toContain('uuid');
});
test('timeout é convertido para resposta controlada 504',async()=>{
  pool.query.mockRejectedValue({code:'ER_QUERY_TIMEOUT'});await expect(repo.list(admin,filters,null,2)).rejects.toMatchObject({status:504,code:'CONSULTA_EXPIRADA'});
});
test('detalhe e correlação também impõem escopo; correlação vazia não consulta',async()=>{
  expect(await repo.detail(manager,'SEGURANCA','id')).toBeNull();expect(pool.query).not.toHaveBeenCalled();
  await repo.detail(manager,'HOTEL','id');expect(pool.query.mock.calls[0][0].sql).toContain('scope.ativo=1');
  expect(await repo.correlation(manager,{})).toEqual([]);
  await repo.correlation(manager,{request_id:'id',operation_id:'operation'});const options=pool.query.mock.calls.at(-1)[0];
  expect(options.sql).toContain('l.request_id=? OR l.operation_id=?');expect(options.sql).not.toContain('tb_log_seguranca');
});

test('consulta de conversa recusa outros perfis sem acessar o banco',async()=>{
  expect(await repo.conversation(manager,'9')).toBeNull();
  expect(await repo.conversation({tipo_usuario:'CLIENTE'},'9')).toBeNull();
  expect(pool.query).not.toHaveBeenCalled();
});
test('consulta de conversa parametriza a mensagem e ordena o resultado cronologicamente',async()=>{
  const msg=(id,data_hora)=>({id,atendimento:'5',data_hora,conteudo:'Teste'});
  pool.query.mockResolvedValue([[msg('10','2026-12-03 10:00:01'),msg('11','2026-12-03 10:00:02'),msg('9','2026-12-03 10:00:00')]]);
  const result=await repo.conversation(admin,'10');
  expect(result.messages.map(m=>m.id)).toEqual(['9','10','11']);expect(result.atendimento).toBe('5');expect(result.truncated).toBe(false);
  const {sql,values}=pool.query.mock.calls[0][0];expect(sql).toContain('WHERE alvo.id_mensagem=?');expect(sql).toContain('LIMIT 101');expect(values).toEqual(['10']);
});
test('conversa inexistente nao retorna dados',async()=>{expect(await repo.conversation(admin,'9')).toBeNull();});
