'use strict';
jest.mock('../../src/repositories/audit-query.repository',()=>({list:jest.fn(),detail:jest.fn(),correlation:jest.fn(),entity:jest.fn(),conversation:jest.fn(),statusLabels:jest.fn()}));
jest.mock('../../src/repositories/reservation-context.repository',()=>({reservationId:jest.fn()}));
jest.mock('../../src/repositories/reservation.repository',()=>({find:jest.fn()}));
jest.mock('../../src/services/reservation-context.service',()=>({read:jest.fn()}));
const {randomUUID}=require('node:crypto');
const repo=require('../../src/repositories/audit-query.repository'),service=require('../../src/services/audit-query.service'),cursor=require('../../src/audit/cursor');
const admin={id_usuario:'2',tipo_usuario:'ADMIN'},manager={id_usuario:'3',tipo_usuario:'GESTOR_HOSPEDAGEM'};
const range={from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'};
const row={domain:'HOTEL',event_id:randomUUID(),evento:'HOTEL_ALTERADO',resultado:'SUCESSO',motivo:'Operacao concluida',origem:'API',actor_id_original:'2',actor_profile:'ADMIN',
  entidade_id_original:'1',hotel_id_original:'1',subject_id_original:null,ocorrido_em:'2026-12-01 12:00:00.123456',registrado_em:'2026-12-01 12:00:00.123456',
  legacy_source:null,legacy_id_log:null,request_id:randomUUID(),operation_id:randomUUID(),metadados:{reason_code:'OPERACAO_CONCLUIDA'},diff:{status:{before:'ATIVO',after:'INATIVO'}}};
beforeEach(()=>{jest.resetAllMocks();repo.correlation.mockResolvedValue([]);repo.entity.mockResolvedValue({id:'1',status:'ATIVO'});});
test('default limita período a sete dias; aceita apenas até 31 dias UTC',()=>{
  const options=service.resolve(admin,{});expect(Date.parse(options.filters.to)-Date.parse(options.filters.from)).toBe(7*86400000);
  expect(()=>service.resolve(admin,{from:'2026-01-01T00:00:00Z',to:'2026-03-01T00:00:00Z'})).toThrow('até 31 dias');
  expect(()=>service.resolve(admin,{...range,from:range.to,to:range.from})).toThrow('até 31 dias');
});
test('cursor preserva microssegundos e período, vincula filtros e usuário',async()=>{
  repo.list.mockResolvedValue([row,{...row,event_id:randomUUID()}]);
  const first=await service.list(admin,{...range,limit:1,domain:'HOTEL'});expect(first.items).toHaveLength(1);expect(first.nextCursor).toBeTruthy();
  const decoded=cursor.decode(first.nextCursor);expect(decoded.time).toBe('2026-12-01T12:00:00.123456Z');
  expect(service.resolve(admin,{domain:'HOTEL',cursor:first.nextCursor}).filters.from).toBe(decoded.from);
  expect(()=>service.resolve(manager,{domain:'HOTEL',cursor:first.nextCursor})).toThrow('outros filtros');
  expect(()=>service.resolve(admin,{domain:'HOTEL',result:'FALHA',cursor:first.nextCursor})).toThrow('outros filtros');
});
test('cursor adulterado e payload assinado inválido são recusados',()=>{
  expect(()=>cursor.decode('invalido')).toThrow('Cursor inválido');
  const token=cursor.encode({v:1});expect(()=>cursor.decode(token)).toThrow('Cursor inválido');
  expect(()=>cursor.decode(token.slice(0,-1)+'!')).toThrow('Cursor inválido');
});
test.each([undefined,{id_usuario:'1',tipo_usuario:'CLIENTE'},{id_usuario:'4',tipo_usuario:'GUIA'}])('serviço recusa papel não autorizado %j',async user=>{
  await expect(service.list(user,{})).rejects.toMatchObject({status:403});expect(repo.list).not.toHaveBeenCalled();
});
test('gestor não lê segurança; domínio e evento precisam ser compatíveis',async()=>{
  await expect(service.list(manager,{domain:'SEGURANCA'})).rejects.toMatchObject({status:403});
  await expect(service.list(admin,{...range,domain:'HOTEL',event:'AUTENTICACAO'})).rejects.toMatchObject({status:422});
});
test('detalhe omite texto livre, campos proibidos e metadados arbitrários',async()=>{
  const secret='CPF 52998224725 JWT eyJhbGciOiJ senha privada mensagem integral';
  repo.detail.mockResolvedValue({...row,motivo:secret,diff:{nome:{before:secret,after:secret},cpf:{after:secret}},
    metadados:{method:'PATCH',http_status:200,route_template:'/api/v1/hoteis/:id',token:secret,body:secret,reason_code:secret}});
  const detail=await service.detail(admin,{domain:'HOTEL',eventId:row.event_id});
  expect(detail.safeChanges).toEqual({nome:{changed:true}});expect(detail.reason).toBeNull();expect(JSON.stringify(detail)).not.toContain(secret);
  expect(detail.metadata).toEqual({method:'PATCH',httpStatus:200,routeTemplate:'/api/v1/hoteis/:id'});
  expect(detail.entity).toEqual({id:'1',state:'ATIVO',href:'/app/hotel/1'});
});
test('diff inválido é omitido e entidade excluída não recebe link',async()=>{
  repo.detail.mockResolvedValue({...row,diff:{status:{after:'CPF 52998224725'}}});repo.entity.mockResolvedValue(null);
  const detail=await service.detail(admin,{domain:'HOTEL',eventId:row.event_id});
  expect(detail.safeChanges).toBeNull();expect(detail.metadata.changesOmitted).toBe(true);expect(detail.entity).toEqual({id:'1',state:'EXCLUIDO',href:null});
});
test('legado mostra fonte autorizada e desconhecidos ficam nulos',()=>{
  const dto=service.dto({...row,evento:'legado sem nome',legacy_source:'tb_log',legacy_id_log:'3',actor_profile:'INVALIDO',resultado:null});
  expect(dto.event).toBe('LEGADO_PENDENTE');expect(dto.legacy).toEqual({source:'tb_log',id:'3'});expect(dto.actor.profile).toBeNull();expect(dto.result).toBeNull();
});
test('detalhe ausente retorna 404 e correlação tem limite explícito',async()=>{
  repo.detail.mockResolvedValue(null);await expect(service.detail(admin,{domain:'HOTEL',eventId:row.event_id})).rejects.toMatchObject({status:404});
  repo.detail.mockResolvedValue(row);repo.correlation.mockResolvedValue(Array(31).fill(row));
  const detail=await service.detail(admin,{domain:'HOTEL',eventId:row.event_id});expect(detail.correlation.items).toHaveLength(30);expect(detail.correlation.truncated).toBe(true);
});

test('administrador consulta a conversa atual do evento de mensagem sem alterar o diff',async()=>{
  const messageRow={...row,domain:'MENSAGEM',evento:'MENSAGEM_CRIADO',entidade_id_original:'9',diff:null};
  const conversation={atendimento:'5',messages:[{id:'9',conteudo:'Mensagem de teste'}],truncated:false};
  repo.detail.mockResolvedValue(messageRow);repo.entity.mockResolvedValue({id:'9'});repo.conversation.mockResolvedValue(conversation);
  const detail=await service.detail(admin,{domain:'MENSAGEM',eventId:row.event_id});
  expect(repo.conversation).toHaveBeenCalledWith(admin,'9');expect(detail.conversation).toEqual(conversation);expect(detail.safeChanges).toBeNull();
  expect(service.dto(messageRow)).not.toHaveProperty('conversation');
});
test.each([manager,{id_usuario:'4',tipo_usuario:'CLIENTE'}])('nao permite conversa a papel sem permissao %j',async user=>{
  await expect(service.detail(user,{domain:'MENSAGEM',eventId:row.event_id})).rejects.toMatchObject({status:403});
  expect(repo.conversation).not.toHaveBeenCalled();
});
test.each([{resultado:'FALHA'},{legacy_source:'tb_log',legacy_id_log:'1'},{evento:'evento desconhecido'}])('nao consulta conversa em evento inelegivel %j',async extra=>{
  repo.detail.mockResolvedValue({...row,domain:'MENSAGEM',evento:'MENSAGEM_CRIADO',diff:null,...extra});
  const detail=await service.detail(admin,{domain:'MENSAGEM',eventId:row.event_id});
  expect(detail).not.toHaveProperty('conversation');expect(repo.conversation).not.toHaveBeenCalled();
});

test('ADMIN abre reserva com contexto proprio e status legiveis; gestor segue bloqueado',async()=>{
  const contexts=require('../../src/services/reservation-context.service');
  require('../../src/repositories/reservation-context.repository').reservationId.mockResolvedValue('3');
  require('../../src/repositories/reservation.repository').find.mockResolvedValue({status_codigo:'CONFIRMADA'});
  contexts.read.mockResolvedValue({reservationId:'3',source:'HISTORICO'});
  repo.statusLabels.mockResolvedValue({'1':'PENDENTE','2':'CONFIRMADA'});
  repo.detail.mockResolvedValue({...row,domain:'RESERVA',evento:'RESERVA_CONFIRMADA',entidade_id_original:'3',diff:{id_status_reserva:{before:'1',after:'2'}},metadados:{reservation_context:{id:'8',version:1,reservationId:'3'},token:'nao-expor'}});
  const result=await service.detail(admin,{domain:'RESERVA',eventId:row.event_id});
  expect(result.entity.href).toBe('/app/reservations/3');expect(result.statusLabels['2']).toBe('CONFIRMADA');
  expect(contexts.read).toHaveBeenCalledWith('3','CONFIRMADA',{id:'8',version:1,reservationId:'3'});
  expect(JSON.stringify(result)).not.toContain('nao-expor');
  await expect(service.detail(manager,{domain:'RESERVA',eventId:row.event_id})).rejects.toMatchObject({status:403});
  repo.detail.mockResolvedValue({...row,domain:'PAGAMENTO',evento:'PAGAMENTO_STATUS_ATUALIZADO',metadados:{reservation_context:{id:'8',version:1,reservationId:'9'}}});
  await expect(service.detail(admin,{domain:'PAGAMENTO',eventId:row.event_id})).rejects.toMatchObject({status:422});
});
