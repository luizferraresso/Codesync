'use strict';
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
jest.mock('../../src/services/search.service', () => ({ list: jest.fn() }));
const pool = require('../../src/config/database');
const search = require('../../src/services/search.service');
const service = require('../../src/services/sac-context.service');
beforeEach(() => jest.resetAllMocks());
test('consulta sempre restringe titular, inclusive administrador, e não vaza transação', async () => {
  pool.execute.mockResolvedValue([[{ id_reserva: '3', status: 'CONFIRMADA', pagamento: 'APROVADO', transacao_externa_id: 'privado' }]]);
  const result = await service.reservationReply({ id_usuario: '6', tipo_usuario: 'ADMIN' }, 'Meu pagamento da reserva #3 foi aprovado?');
  expect(pool.execute.mock.calls[0][0]).toContain('WHERE r.id_usuario=? AND r.id_reserva=?');
  expect(pool.execute.mock.calls[0][1]).toEqual(['6', '3']);
  expect(result.resposta).toContain('aprovado');
  expect(JSON.stringify(result)).not.toContain('privado');
  expect(result.actions[0].href).toBe('/app/reservations/3');
});
test('reserva alheia não revela existência e orientação de cancelamento continua na FAQ', async () => {
  pool.execute.mockResolvedValue([[]]);
  expect((await service.reservationReply({id_usuario: '8'}, 'Reserva #3')).resposta).toContain('Não encontrei');
  expect(await service.reservationReply({id_usuario: '8'}, 'Como cancelar minha reserva?')).toBeNull();
});
test('busca inválida não consulta disponibilidade', async () => {
  await expect(service.searchReply({cidade: 'Araxa',checkin:'2020-01-01',checkout:'2020-01-02',hospedes:2})).rejects.toMatchObject({status:400});
  expect(search.list).not.toHaveBeenCalled();
});
test('busca usa catálogo público, filtros completos e links locais', async () => {
  const day = n => new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  search.list.mockResolvedValue([{id_hotel:'2',nome:'Hotel teste',oferta:{total:'200.00',quartos:1}}]);
  const result = await service.searchReply({cidade:'Araxa',checkin:day(2),checkout:day(4),hospedes:2});
  expect(search.list).toHaveBeenCalledWith(null,expect.objectContaining({cidade:'Araxa',hospedes:2,limit:5}));
  expect(result.resposta).toContain('200.00');
  expect(result.actions[0].href).toMatch(/^\/app\/hotel\/2\?/);
});
test('sugestões do painel: situação consulta a conta; procedimentos continuam na FAQ', async () => {
  pool.execute.mockResolvedValue([[{ id_reserva: '9', status: 'CONFIRMADA', pagamento: 'APROVADO' }]]);
  const status = await service.reservationReply({ id_usuario: '2' }, 'Como está minha reserva?');
  expect(status).toMatchObject({ modo: 'consulta' });
  expect(pool.execute.mock.calls[0][1]).toEqual(['2']);
  for (const text of ['Como cancelar minha reserva?', 'Como funciona o reembolso?', 'Quais são os meios de pagamento?'])
    expect(await service.reservationReply({ id_usuario: '2' }, text)).toBeNull();
  expect(pool.execute).toHaveBeenCalledTimes(1);
});
