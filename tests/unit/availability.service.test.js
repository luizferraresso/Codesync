'use strict';
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
const pool = require('../../src/config/database');
const availability = require('../../src/services/availability.service');

const row = (extra = {}) => ({ id_tipo_quarto: '8', quantidade: 1, id_reserva: '1', status_codigo: 'CONFIRMADA', recente: 0, ...extra });
beforeEach(() => jest.resetAllMocks());

test('soma pagas, pendentes recentes e pendentes com link aberto; ignora pendente abandonada', async () => {
  pool.execute
    .mockResolvedValueOnce([[row(), row({ id_reserva: '2', status_codigo: 'CONCLUIDA', quantidade: 2 }),
      row({ id_reserva: '3', status_codigo: 'PENDENTE', recente: 1 }),
      row({ id_reserva: '4', status_codigo: 'PENDENTE', recente: 0 }),
      row({ id_reserva: '5', status_codigo: 'PENDENTE', recente: '0', id_tipo_quarto: '9' })]])
    .mockResolvedValueOnce([[{ id_reserva: '5' }]]);
  const result = await availability.occupied(['8', 9], '2099-01-01', '2099-01-03');
  expect(result.get('8')).toBe(4);
  expect(result.get('9')).toBe(1);
  const [sql, params] = pool.execute.mock.calls[0];
  // Sobreposição: checkin < fim pedido e checkout > início pedido (borda do checkout livre).
  expect(sql).toMatch(/r\.checkin < \? AND r\.checkout > \?/);
  expect(sql).toMatch(/INTERVAL 60 MINUTE/);
  expect(sql).not.toMatch(/FOR SHARE/);
  expect(params).toEqual(['8', '9', '2099-01-03', '2099-01-01']);
  const [linkSql, linkParams] = pool.execute.mock.calls[1];
  expect(linkSql).toMatch(/INTERVAL 35 MINUTE/);
  expect(linkParams).toEqual(['4', '5']);
});

test('com bloqueio e exclusão da própria reserva, usa leitura bloqueante na transação', async () => {
  const tx = { execute: jest.fn().mockResolvedValueOnce([[]]) };
  const result = await availability.occupied(['8'], '2099-01-01', '2099-01-03', { exclude: '7', tx, lock: true });
  expect(result.get('8')).toBe(0);
  const [sql, params] = tx.execute.mock.calls[0];
  expect(sql).toMatch(/AND r\.id_reserva <> \?/);
  expect(sql).toMatch(/FOR SHARE OF i, r/);
  expect(params).toEqual(['8', '2099-01-03', '2099-01-01', '7']);
  expect(tx.execute).toHaveBeenCalledTimes(1);
  expect(pool.execute).not.toHaveBeenCalled();
});

test('lista vazia não consulta o banco; livres nunca ficam negativos', async () => {
  expect((await availability.occupied([], '2099-01-01', '2099-01-02')).size).toBe(0);
  expect(pool.execute).not.toHaveBeenCalled();
  expect(availability.free({ quantidade_disponivel: 3 }, 1)).toBe(2);
  expect(availability.free({ quantidade_disponivel: 1 }, 4)).toBe(0);
  expect(availability.free({ quantidade_disponivel: '2' }, undefined)).toBe(2);
});

test('pendente antiga com link: leitura de pagamentos também bloqueante', async () => {
  const tx = { execute: jest.fn().mockResolvedValueOnce([[row({ status_codigo: 'PENDENTE' })]]).mockResolvedValueOnce([[]]) };
  const result = await availability.occupied(['8'], '2099-01-01', '2099-01-02', { tx, lock: true });
  expect(result.get('8')).toBe(0);
  expect(tx.execute.mock.calls[1][0]).toMatch(/FOR SHARE OF p/);
});
