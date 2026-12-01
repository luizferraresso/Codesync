'use strict';
jest.mock('../../src/repositories/legacy-audit-query.repository',()=>({boundary:jest.fn(),summary:jest.fn(),list:jest.fn(),detail:jest.fn()}));
const repo=require('../../src/repositories/legacy-audit-query.repository'),service=require('../../src/services/legacy-audit-query.service');
const admin={id_usuario:'6',tipo_usuario:'ADMIN'};
const row={id_log:'303',data_hora:'2001-01-02 03:04:05',acao:'AUTENTICACAO',entidade:'AUTH',operacao:'POST',resultado:'NEGADO',
  id_usuario:'6',perfil:'ADMIN',classification:'NAO_MAPEADO',reason_code:'UNKNOWN_PRODUCER',origem:'API'};
beforeEach(()=>{jest.resetAllMocks();repo.boundary.mockResolvedValue({highWatermark:'303',readonly:1});
  repo.summary.mockResolvedValue({total:'303',classified:'25',unmapped:'278',pending:'0',oldestAt:row.data_hora,newestAt:row.data_hora});repo.list.mockResolvedValue([row]);});
test('arquivo completo não aplica período implícito e distingue total de correspondências',async()=>{
  const page=await service.list(admin,{});expect(page.items[0].occurredAt).toBe('2001-01-02T03:04:05.000000Z');
  expect(page.summary).toMatchObject({total:303,classified:25,unmapped:278,readonly:true});expect(repo.list.mock.calls[0][0].from).toBeUndefined();
});
test.each([undefined,{tipo_usuario:'CLIENTE'},{tipo_usuario:'GUIA'},{tipo_usuario:'GESTOR_HOSPEDAGEM'},{tipo_usuario:'OPERADOR_SAC'}])('somente ADMIN consulta lista e detalhe (%j)',async user=>{
  await expect(service.list(user,{})).rejects.toMatchObject({status:403});await expect(service.detail(user,{id:'1'})).rejects.toMatchObject({status:403});expect(repo.boundary).not.toHaveBeenCalled();
});
test('cursor é assinado, separado do cursor de domínio e vinculado a usuário/filtro/marco',async()=>{
  repo.list.mockResolvedValue([row,{...row,id_log:'302'}]);const page=await service.list(admin,{limit:1});expect(page.nextCursor).toBeTruthy();
  await service.list(admin,{limit:1,cursor:page.nextCursor});expect(repo.list.mock.calls.at(-1).slice(1,3)).toEqual(['303','303']);
  for(const [user,query]of [[admin,{cursor:page.nextCursor+'x'}],[{...admin,id_usuario:'7'},{cursor:page.nextCursor}],[admin,{result:'FALHA',cursor:page.nextCursor}]])
    await expect(service.list(user,query)).rejects.toMatchObject({status:422});
  repo.boundary.mockResolvedValue({highWatermark:'304'});await expect(service.list(admin,{cursor:page.nextCursor})).rejects.toMatchObject({status:422});
  expect(()=>require('../../src/audit/cursor').decode(page.nextCursor)).toThrow();
});
test('identificadores SQL, filtros extras e períodos inválidos são recusados',async()=>{
  for(const query of [{id:'1 OR 1=1'},{table:'tb_usuario'},{classification:'tb_log'},{from:'2026-12-01T00:00:00Z'},
    {from:'2026-01-01T00:00:00Z',to:'2026-03-01T00:00:00Z'},{from:'2026-02-31T00:00:00Z',to:'2026-03-01T00:00:00Z'}])
    await expect(service.list(admin,query)).rejects.toMatchObject({status:422});
});
test('detalhe não expõe conteúdo livre, CPF, tokens, IP, hash ou rótulos contaminados',async()=>{
  const secret='CPF 52998224725 senha JWT token mensagem integral';
  repo.detail.mockResolvedValue({...row,acao:secret,entidade:secret,perfil:secret,origem:secret,operacao:secret,motivo:secret,detalhes:secret,
    diff:secret,metadados:{body:secret},ip:'192.0.2.1',reason_code:'__proto__'});
  const detail=await service.detail(admin,{id:'303'});expect(JSON.stringify(detail)).not.toContain(secret);expect(JSON.stringify(detail)).not.toContain('192.0.2.1');
  expect(detail).toMatchObject({id:'LEGADO:303',event:null,originalEntity:null,classificationReason:'Classificação histórica não disponível'});expect(detail.actor.profile).toBeNull();
});
test('detalhe sinaliza cópia de domínio sem fabricar diffs ou vínculo ausente',async()=>{
  repo.detail.mockResolvedValue({...row,classification:'IMPORTADO',reason_code:'ALREADY_PRESENT',domain:'SEGURANCA',mapped_event_id:'67d3f634-a03d-4212-b1ef-f85ec16920cd'});
  const detail=await service.detail(admin,{id:'303'});expect(detail.mappedEvent.domain).toBe('SEGURANCA');expect(detail).not.toHaveProperty('safeChanges');
  repo.detail.mockResolvedValue(null);await expect(service.detail(admin,{id:'303'})).rejects.toMatchObject({status:404});
});
test('controle ausente falha de modo explícito',async()=>{repo.boundary.mockResolvedValue(null);await expect(service.list(admin,{})).rejects.toMatchObject({status:503});});
