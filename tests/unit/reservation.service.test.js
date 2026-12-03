jest.mock('../../src/services/restriction.service',()=>({...jest.requireActual('../../src/services/restriction.service'),guard:async()=>{},assertAllowed:async()=>{},blocked:async()=>false,reservationAllowed:async()=>true}));
// Fixture de negócio: atomicidade real coberta por docs/auditoria/test-l2.cjs.
jest.mock('../../src/audit/mutation',()=>({wrap:fn=>fn}));
jest.mock('../../src/config/database',()=>({execute:jest.fn(),getConnection:jest.fn()}));
jest.mock('../../src/repositories/reservation.repository');
jest.mock('../../src/repositories/tour.repository');
jest.mock('../../src/services/reservation-context.service',()=>({capture:jest.fn()}));
jest.mock('../../src/services/availability.service',()=>({...jest.requireActual('../../src/services/availability.service'),occupied:jest.fn()}));
const availability=require('../../src/services/availability.service');
const pool=require('../../src/config/database');
const repo=require('../../src/repositories/reservation.repository');
const tours=require('../../src/repositories/tour.repository');
const service=require('../../src/services/reservation.service');
const client={id_usuario:'2',tipo_usuario:'CLIENTE'},admin={id_usuario:'1',tipo_usuario:'ADMIN'};
let tx;
beforeEach(()=>{
  jest.resetAllMocks();
  tx={beginTransaction:jest.fn(),execute:jest.fn().mockResolvedValue([{insertId:5}]),commit:jest.fn(),rollback:jest.fn(),release:jest.fn()};
  pool.getConnection.mockResolvedValue(tx); repo.statusId.mockResolvedValue('1');
  repo.find.mockResolvedValue({id_usuario:'2',status_codigo:'PENDENTE'});repo.blockingPayment.mockResolvedValue(false);
  tours.forReservations.mockResolvedValue([]);tours.cancelForReservation.mockResolvedValue(0);
  availability.occupied.mockResolvedValue(new Map());
});
test('listagem delega escopo do usuario',async()=>{repo.listFor.mockResolvedValue([]);expect(await service.list(client)).toEqual([]);expect(repo.listFor).toHaveBeenCalledWith(client);});
test('leitura recusa reserva de outro cliente',async()=>{repo.find.mockResolvedValue({id_usuario:'9'});await expect(service.get(client,'5')).rejects.toMatchObject({status:403});});
test('reserva inexistente retorna 404',async()=>{repo.find.mockResolvedValue(null);await expect(service.get(client,'5')).rejects.toMatchObject({status:404});});
test('admin consulta reserva de outro cliente',async()=>expect(await service.get(admin,'5')).toMatchObject({id_usuario:'2'}));
test('cria rascunho e historico atomicamente',async()=>{
  await service.create(client,{checkin:'2099-01-01',checkout:'2099-01-02',quantidade_hospedes:2});
  expect(tx.execute).toHaveBeenCalledTimes(2);expect(tx.commit).toHaveBeenCalled();expect(tx.release).toHaveBeenCalled();
});
test('data passada nao abre transacao',async()=>{
  await expect(service.create(client,{checkin:'2000-01-01'})).rejects.toMatchObject({status:422});expect(pool.getConnection).not.toHaveBeenCalled();
});
test('falha ao criar historico reverte rascunho',async()=>{
  tx.execute.mockResolvedValueOnce([{insertId:5}]).mockRejectedValueOnce(new Error('historico'));
  await expect(service.create(client,{checkin:'2099-01-01',checkout:'2099-01-02',quantidade_hospedes:2})).rejects.toThrow('historico');
  expect(tx.rollback).toHaveBeenCalled();expect(tx.commit).not.toHaveBeenCalled();
});
test('edita observacao de rascunho',async()=>{await service.patch(client,'5',{observacoes:'Teste'});expect(pool.execute).toHaveBeenCalledWith(expect.any(String),['Teste','5']);});
test.each([{}, {observacoes:'Teste'}])('recusa edicao invalida %j',async data=>{
  if(Object.keys(data).length) repo.find.mockResolvedValue({id_usuario:'2',status_codigo:'CONFIRMADA'});
  await expect(service.patch(client,'5',data)).rejects.toMatchObject({status:Object.keys(data).length?409:422});
});
test('cancela com bloqueio e historico',async()=>{
  expect(await service.cancelPendingDraft(client,'5')).toEqual({id:'5',status:'CANCELADA'});
  expect(repo.find).toHaveBeenCalledWith('5',tx,true);expect(tx.commit).toHaveBeenCalled();
});
test.each([
  [null,false,404], [{id_usuario:'9',status_codigo:'PENDENTE'},false,403],
  [{id_usuario:'2',status_codigo:'CONFIRMADA'},false,409], [{id_usuario:'2',status_codigo:'PENDENTE'},true,409]
])('cancelamento protegido %#',async(booking,paid,status)=>{
  repo.find.mockResolvedValue(booking);repo.blockingPayment.mockResolvedValue(paid);
  await expect(service.cancelPendingDraft(client,'5')).rejects.toMatchObject({status});
  expect(tx.rollback).toHaveBeenCalled();expect(tx.release).toHaveBeenCalled();expect(tx.commit).not.toHaveBeenCalled();
});

describe('reserva com quarto: preço calculado no servidor',()=>{
  const room=(extra={})=>({id_tipo_quarto:'8',id_hotel:'2',nome:'Suite',capacidade:2,valor_diaria:'350.50',quantidade_disponivel:3,status:'DISPONIVEL',
    estado_publicacao:'APROVADA',publicado_legado:0,hotel_status:'ATIVO',hotel_estado_publicacao:'APROVADA',hotel_publicado_legado:0,...extra});
  const data=(extra={})=>({checkin:'2099-01-01',checkout:'2099-01-04',quantidade_hospedes:3,id_tipo_quarto:'8',quantidade_quartos:2,...extra});
  test('total = diária × noites × quantidade, em centavos, gravado com o item na mesma transação',async()=>{
    repo.roomForBooking.mockResolvedValue(room());repo.items.mockResolvedValue([]);
    await service.create(client,data());
    const reserva=tx.execute.mock.calls.find(([sql])=>sql.includes('INSERT INTO tb_reserva '));
    expect(reserva[1][6]).toBe('2103.00');
    const item=tx.execute.mock.calls.find(([sql])=>sql.includes('tb_item_reserva'));
    expect(item[1]).toEqual(['5','8',2,'350.50','2103.00']);
    expect(tx.commit).toHaveBeenCalled();
  });
  test('quarto legado publicado e quantidade padrão 1',async()=>{
    repo.roomForBooking.mockResolvedValue(room({estado_publicacao:null,publicado_legado:1,valor_diaria:'99.9'}));
    await service.create(client,data({quantidade_quartos:undefined,quantidade_hospedes:2}));
    const item=tx.execute.mock.calls.find(([sql])=>sql.includes('tb_item_reserva'));
    expect(item[1]).toEqual(['5','8',1,'99.90','299.70']);
  });
  test.each([
    ['inexistente',null,{},404],
    ['quarto não publicado',room({estado_publicacao:'ENVIADA'}),{},404],
    ['quarto indisponível',room({status:'MANUTENCAO'}),{},404],
    ['hotel inativo',room({hotel_status:'INATIVO'}),{},404],
    ['hotel não publicado',room({hotel_estado_publicacao:'RASCUNHO'}),{},404],
    ['sem quartos suficientes',room({quantidade_disponivel:1}),{},409],
    ['acima da capacidade',room(),{quantidade_hospedes:5},422],
    ['mais de 30 noites',room(),{checkout:'2099-02-15'},422],
    ['diária zero',room({valor_diaria:'0.00'}),{},422],
    ['diária inválida',room({valor_diaria:'abc'}),{},'erro']
  ])('recusa %s e reverte',async(_name,found,extra,status)=>{
    repo.roomForBooking.mockResolvedValue(found);
    const result=expect(service.create(client,data(extra))).rejects;
    if(status==='erro') await result.toThrow('Valor monetario invalido'); else await result.toMatchObject({status});
    expect(tx.rollback).toHaveBeenCalled();
    expect(tx.execute.mock.calls.some(([sql])=>sql.includes('INSERT INTO tb_reserva '))).toBe(false);
  });
  test('disponibilidade por data: bloqueia o quarto e recusa sem vaga no período (409)',async()=>{
    repo.roomForBooking.mockResolvedValue(room());
    availability.occupied.mockResolvedValue(new Map([['8',2]]));
    await expect(service.create(client,data())).rejects.toMatchObject({status:409,code:'QUARTO_SEM_VAGA'});
    expect(repo.roomForBooking).toHaveBeenCalledWith('8',tx,true);
    expect(availability.occupied).toHaveBeenCalledWith(['8'],'2099-01-01','2099-01-04',{tx,lock:true});
    expect(tx.execute.mock.calls.some(([sql])=>sql.includes('INSERT INTO tb_reserva '))).toBe(false);
  });
  test('disponibilidade por data: aceita quando sobram quartos livres no período',async()=>{
    repo.roomForBooking.mockResolvedValue(room());repo.items.mockResolvedValue([]);
    availability.occupied.mockResolvedValue(new Map([['8',1]]));
    await service.create(client,data());
    expect(tx.commit).toHaveBeenCalled();
  });
  test('total acima do limite do banco é recusado',async()=>{
    repo.roomForBooking.mockResolvedValue(room({valor_diaria:'9999999999.99',quantidade_disponivel:10,capacidade:10}));
    await expect(service.create(client,data({quantidade_quartos:10}))).rejects.toMatchObject({status:422,code:'VALOR_INVALIDO'});
  });
  test('detalhe inclui os itens da reserva',async()=>{
    repo.items.mockResolvedValue([{id_tipo_quarto:'8'}]);
    expect(await service.detail(client,'5')).toMatchObject({id_usuario:'2',itens:[{id_tipo_quarto:'8'}]});
  });
});
test('cancelamento encerra a contratação de guia do passeio na mesma transação',async()=>{
  await service.cancelPendingDraft(client,'5');
  expect(tours.cancelForReservation).toHaveBeenCalledWith('5',tx);
});
test('listagem e detalhe trazem o bloco do passeio com guia',async()=>{
  repo.listFor.mockResolvedValue([{id_reserva:'5',status_codigo:'PENDENTE'}]);repo.items.mockResolvedValue([]);
  tours.forReservations.mockResolvedValue([{id_reserva_guia:'8',id_reserva:'5',id_guia:'3',guia_nome:'Ana',data_servico:'2099-01-01',status:'PENDENTE',valor:'10.00'}]);
  expect((await service.list(client))[0].passeio).toMatchObject({id_contratacao:'8',situacao:'AGUARDANDO_ACEITE',contato_guia:null});
  repo.find.mockResolvedValue({id_reserva:'5',id_usuario:'2',status_codigo:'PENDENTE'});
  expect((await service.detail(client,'5')).passeio).toMatchObject({guia_nome:'Ana'});
});

describe('detalhe: hospedagem e endereço conforme o pagamento',()=>{
  const stay={id_hotel:'3',nome:'Hotel Demo',telefone:'3433330000',email:'contato@hotel.example',checkin_inicio:'14:00:00',checkout_fim:'12:00:00',
    rua:'Rua das Flores',numero:'100',complemento:null,bairro:'Centro',cidade:'Uberlândia',estado:'MG',cep:'38400000'};
  beforeEach(()=>{repo.items.mockResolvedValue([{id_tipo_quarto:'8',id_hotel:'3'}]);repo.stay.mockResolvedValue(stay);repo.approvedAt.mockResolvedValue('2099-01-02 10:00:00');});
  test('pendente: só bairro, cidade e UF; sem endereço, contato nem data de pagamento',async()=>{
    const r=await service.detail(client,'5');
    expect(r.hospedagem).toEqual({id_hotel:'3',nome:'Hotel Demo',checkin_inicio:'14:00:00',checkout_fim:'12:00:00',
      localizacao:{bairro:'Centro',cidade:'Uberlândia',uf:'MG'},endereco:null,contato:null});
    expect(r.pago_em).toBeNull();
    expect(repo.approvedAt).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toMatch(/Rua das Flores|38400000|3433330000|contato@hotel/);
  });
  test.each(['CONFIRMADA','CONCLUIDA'])('%s: endereço completo, contato e data do pagamento',async status=>{
    repo.find.mockResolvedValue({id_usuario:'2',status_codigo:status});
    const r=await service.detail(client,'5');
    expect(r.hospedagem.endereco).toEqual({rua:'Rua das Flores',numero:'100',complemento:null,bairro:'Centro',cidade:'Uberlândia',uf:'MG',cep:'38400000'});
    expect(r.hospedagem.contato).toEqual({telefone:'3433330000',email:'contato@hotel.example'});
    expect(r.pago_em).toBe('2099-01-02 10:00:00');
  });
  test('cancelada não revela endereço',async()=>{
    repo.find.mockResolvedValue({id_usuario:'2',status_codigo:'CANCELADA'});
    expect((await service.detail(client,'5')).hospedagem.endereco).toBeNull();
  });
  test('paga sem endereço cadastrado nem pagamento localizado',async()=>{
    repo.find.mockResolvedValue({id_usuario:'2',status_codigo:'CONFIRMADA'});
    repo.stay.mockResolvedValue({id_hotel:'3',nome:'Hotel Demo'});repo.approvedAt.mockResolvedValue(null);
    const r=await service.detail(client,'5');
    expect(r.hospedagem).toMatchObject({localizacao:null,endereco:null,contato:{telefone:null,email:null},checkin_inicio:null});
    expect(r.pago_em).toBeNull();
  });
  test('rascunho sem quarto e passeio não têm hospedagem',async()=>{
    repo.items.mockResolvedValue([]);
    expect((await service.detail(client,'5')).hospedagem).toBeNull();
    expect(repo.stay).not.toHaveBeenCalled();
  });
  test('outro cliente continua recebendo 403',async()=>{
    repo.find.mockResolvedValue({id_usuario:'9',status_codigo:'CONFIRMADA'});
    await expect(service.detail(client,'5')).rejects.toMatchObject({status:403});
    expect(repo.stay).not.toHaveBeenCalled();
  });
});
