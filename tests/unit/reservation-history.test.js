jest.mock('../../src/repositories/reservation-history.repository',()=>({watermarks:jest.fn(),page:jest.fn()}));
jest.mock('../../src/services/reservation-context.service',()=>({read:jest.fn()}));
jest.mock('../../src/services/reservation.service',()=>({get:jest.fn()}));
const repo=require('../../src/repositories/reservation-history.repository');
const reservations=require('../../src/services/reservation.service');
const history=require('../../src/services/reservation-history.service');
const owner={id_usuario:'6',tipo_usuario:'CLIENTE'};
const event=(extra={})=>({fonte:'RESERVA',id:'1',momento:'2026-12-04 00:01:02.123456',estado:'CONFIRMADA',ator:'6',valor:null,simulacao:0,...extra});
beforeEach(()=>{jest.resetAllMocks();reservations.get.mockResolvedValue({id_usuario:'6',status_codigo:'CONFIRMADA'});repo.watermarks.mockResolvedValue({reserva:'9',pagamento:'5',estorno:'0'});repo.page.mockResolvedValue([event(),event({id:'2'})]);});
test('pagina estavel vincula cursor ao titular, reserva e marcas dos registros',async()=>{
  const first=await history.read(owner,'3',{limit:1});
  expect(first.items[0].occurredAt).toBe('2026-12-04T00:01:02.123456Z');expect(first.nextCursor).toBeTruthy();
  repo.watermarks.mockClear();await history.read(owner,'3',{cursor:first.nextCursor});
  expect(repo.watermarks).not.toHaveBeenCalled();
  expect(repo.page).toHaveBeenLastCalledWith('3',{reserva:'9',pagamento:'5',estorno:'0'},{time:'2026-12-04 00:01:02.123456',source:'RESERVA',id:'1'},31);
  await expect(history.read({...owner,id_usuario:'7'},'3',{cursor:first.nextCursor})).rejects.toMatchObject({status:422});
  await expect(history.read(owner,'4',{cursor:first.nextCursor})).rejects.toMatchObject({status:422});
  await expect(history.read(owner,'3',{cursor:first.nextCursor+'x'})).rejects.toMatchObject({status:422});
});
test('autoriza antes de consultar historicos ou contexto',async()=>{
  reservations.get.mockRejectedValue(Object.assign(new Error('Acesso negado'),{status:403}));
  await expect(history.read(owner,'3')).rejects.toMatchObject({status:403});expect(repo.page).not.toHaveBeenCalled();
});
test.each([{limit:0},{limit:101},{limit:'abc'},{cursor:'x'.repeat(2049)},{hotelId:'3'}])('recusa paginacao invalida %j',async query=>{
  await expect(history.read(owner,'3',query)).rejects.toMatchObject({status:422});
});
test('distingue simulacao, autorizacao e execucao do estorno sem expor identidade interna',()=>{
  expect(history.entry(event({fonte:'PAGAMENTO',estado:'APROVADO',simulacao:1}), '6').label).toContain('simulação local');
  const authorized=history.entry(event({fonte:'ESTORNO',estado:'APROVADA',execucao:'PROCESSANDO',ator:'999'}),'6');
  expect(authorized.label).toContain('Estorno autorizado');expect(authorized.label).not.toContain('Reembolso confirmado');expect(authorized.actor).toBe('Equipe responsável');
  expect(JSON.stringify(authorized)).not.toContain('999');
  expect(history.entry(event({fonte:'ESTORNO',estado:'APROVADA',execucao:'CONFIRMADA'}),'6').label).toContain('Reembolso confirmado');
  expect(history.entry(event({acao:'PASSEIO_ACEITO',estado:'PENDENTE'}),'6').label).toBe('Passeio aceito pelo guia');
});
