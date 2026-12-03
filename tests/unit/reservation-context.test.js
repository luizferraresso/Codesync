jest.mock('../../src/repositories/reservation-context.repository',()=>({live:jest.fn(),latest:jest.fn(),insert:jest.fn(),byId:jest.fn(),reservationId:jest.fn()}));
const repo=require('../../src/repositories/reservation-context.repository');
const service=require('../../src/services/reservation-context.service');
const context=require('../../src/audit/context');
const {data}=require('../helpers/reservation-context');
const row=()=>({id_contexto:'8',id_reserva:'4',versao:1,capturado_em:'2026-12-03 23:59:59.123456',conteudo:service.content(data())});
beforeEach(()=>{jest.resetAllMocks();repo.live.mockImplementation(async()=>data());repo.reservationId.mockResolvedValue('4');});

test('captura tipada na transacao preserva versoes, local e horario civil, sem inferir fuso',async()=>{
  const tx={}; repo.latest.mockResolvedValue(null);repo.insert.mockResolvedValue(row());
  const result=await context.transactions.run(tx,()=>service.capture('4',tx));
  expect(result).toMatchObject({source:'HISTORICO',version:1,capturedAt:'2026-12-03T23:59:59.123456Z'});
  expect(result.data.itens[0]).toMatchObject({hotel:'Pousada Histórica',hotelVersao:1,quartoVersao:2,entrada:'14:00:00',fuso:null});
  expect(result.data.checkin).toBe('2099-01-10');
});
test('nao sobrescreve contexto existente nem captura fora da transacao',async()=>{
  await expect(service.capture('4',{})).rejects.toThrow('transacao ativa');
  repo.latest.mockResolvedValue(row());const tx={};
  await expect(context.transactions.run(tx,()=>service.capture('4',tx))).rejects.toThrow('nao sobrescrever');
  expect(repo.insert).not.toHaveBeenCalled();
});
test('contexto imutavel nao muda ao alterar cadastro; endereco so em estado pago',async()=>{
  repo.latest.mockResolvedValue(row());
  const changed=data();changed.items[0].hotel='Novo nome';repo.live.mockResolvedValue(changed);
  const paid=await service.read('4','CONFIRMADA');
  expect(paid.data.itens[0].hotel).toBe('Pousada Histórica');
  expect(paid.data.itens[0].endereco.rua).toBe('Rua Comercial');
  for(const status of ['PENDENTE','CANCELADA','NAO_COMPARECEU'])expect((await service.read('4',status)).data.itens[0].endereco).toBeNull();
});
test('evento legado nao recebe snapshot posterior; dados atuais sao rotulados',async()=>{
  repo.latest.mockResolvedValue(row());
  const result=await service.read('4','PENDENTE',null);
  expect(result).toMatchObject({source:'CADASTRO_ATUAL',version:null,capturedAt:null});
  expect(repo.latest).not.toHaveBeenCalled();
  expect(result.data.itens[0].endereco).toBeNull();
});
test('referencia historica exige a mesma reserva e versao',async()=>{
  repo.byId.mockResolvedValue(row());
  await service.read('4','CONFIRMADA',{id:'8',version:1});
  expect(repo.byId).toHaveBeenCalledWith('8','4',undefined);
  expect((await service.read('4','CONFIRMADA',{id:'8',version:2})).source).toBe('CADASTRO_ATUAL');
});
test('metadados server-side vinculam pagamento a reserva e derivam hotel dos itens',async()=>{
  repo.latest.mockResolvedValue(row());
  const event={domain:'PAGAMENTO',entityId:'9',result:'SUCESSO',metadata:{}};
  await service.enrich(event,{});
  expect(repo.reservationId).toHaveBeenCalledWith('PAGAMENTO','9',{});
  expect(event.metadata.reservation_context).toEqual({id:'8',version:1,reservationId:'4'});
  expect(event.hotelId).toBe('3');
  const multi=row();multi.conteudo.itens.push({...multi.conteudo.itens[0],id:'10',hotelId:'11'});repo.latest.mockResolvedValue(multi);
  await service.enrich(event,{});expect(event.hotelId).toBeNull();
});
test('nao fabrica snapshot em eventos antigos, falhas ou dominios alheios',async()=>{
  const event={domain:'RESERVA',entityId:'4',result:'SUCESSO',metadata:{}};
  await service.enrich(event,{});expect(event.metadata).toEqual({});
  repo.latest.mockClear();
  for(const input of [{...event,result:'FALHA'},{...event,domain:'HOTEL'}])await service.enrich(input,{});
  expect(repo.latest).not.toHaveBeenCalled();
});
test('allowlist exclui dados pessoais e relato; nao inventa local do passeio',()=>{
  const source=data();source.reservation.cpf='privado';source.items[0].email='privado';source.items[0].observacoes='privado';
  expect(JSON.stringify(service.content(source))).not.toContain('privado');
  source.items=[];source.tours=[{id_reserva_guia:'1',id_guia:'2',nome:'Guia Exemplo',versao:1,data_servico:'2099-01-10',horario_inicio:null,horario_fim:null}];
  expect(service.content(source).passeio).toMatchObject({inicio:null,fim:null,local:null,fuso:null});
});
