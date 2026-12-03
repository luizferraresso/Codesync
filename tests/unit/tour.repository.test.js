'use strict';
// Consultas do passeio com executor simulado: parâmetros posicionais, bloqueios e regras do SQL.
// O comportamento real (concorrência, transação) é coberto em tests/db/tours.db.test.js.
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
const pool = require('../../src/config/database');
const repo = require('../../src/repositories/tour.repository');

let tx;
beforeEach(() => {
  jest.resetAllMocks();
  tx = { execute: jest.fn().mockResolvedValue([[]]) };
  pool.execute.mockResolvedValue([[]]);
});
const sql = (index = 0) => tx.execute.mock.calls[index][0];
const params = (index = 0) => tx.execute.mock.calls[index][1];

test('bloqueia guia e cliente com FOR UPDATE e devolve null quando não existem', async () => {
  expect(await repo.lockGuide('3', tx)).toBeNull();
  expect(sql()).toMatch(/FROM tb_guia g WHERE g.id_guia = \? FOR UPDATE/);
  expect(await repo.lockUser('2', tx)).toBeNull();
  expect(sql(1)).toMatch(/FROM tb_usuario WHERE id_usuario = \? FOR UPDATE/);
  tx.execute.mockResolvedValueOnce([[{ id_guia: '3' }]]);
  expect(await repo.lockGuide('3', tx)).toEqual({ id_guia: '3' });
});
test('guia do usuário: leitura simples ou bloqueada', async () => {
  pool.execute.mockResolvedValueOnce([[{ id_guia: '3' }]]);
  expect(await repo.guideOfUser('7')).toEqual({ id_guia: '3' });
  expect(pool.execute.mock.calls[0][0]).not.toMatch(/FOR UPDATE/);
  await repo.guideOfUser('7', tx, true);
  expect(sql()).toMatch(/FOR UPDATE/);
});
test('dia ocupado só por contratação CONFIRMADA de reserva não cancelada', async () => {
  expect(await repo.dayTaken('3', '2099-01-01', tx)).toBe(false);
  expect(sql()).toMatch(/rg.status = 'CONFIRMADA' AND s.codigo <> 'CANCELADA'/);
  expect(params()).toEqual(['3', '2099-01-01']);
  tx.execute.mockResolvedValueOnce([[{ 1: 1 }]]);
  expect(await repo.dayTaken('3', '2099-01-01', tx)).toBe(true);
});
test('solicitação aberta do mesmo cliente e contagem de pendentes futuras', async () => {
  tx.execute.mockResolvedValueOnce([[{ 1: 1 }]]);
  expect(await repo.openRequestOf('2', '3', '2099-01-01', tx)).toBe(true);
  expect(params()).toEqual(['2', '3', '2099-01-01']);
  tx.execute.mockResolvedValueOnce([[{ total: '4' }]]);
  expect(await repo.pendingCount('2', '2026-12-03', tx)).toBe(4);
  expect(sql(1)).toMatch(/rg.data_servico > \?/);
  expect(params(1)).toEqual(['2', '2026-12-03']);
  tx.execute.mockResolvedValueOnce([[]]);
  expect(await repo.pendingCount('2', '2026-12-03', tx)).toBe(0);
});
test('insere contratação PENDENTE com horários opcionais nulos', async () => {
  tx.execute.mockResolvedValueOnce([{ insertId: 40 }]);
  expect(await repo.insert({ id_reserva: '90', id_guia: '3', data_servico: '2099-01-01', valor: '180.50' }, tx)).toBe('40');
  expect(params()).toEqual(['90', '3', '2099-01-01', null, null, '180.50']);
});
test('contratação com bloqueio trava a reserva antes da contratação; inexistente devolve null', async () => {
  expect(await repo.booking('40', tx, true)).toBeNull();
  expect(tx.execute).toHaveBeenCalledTimes(1);
  tx.execute.mockReset();
  tx.execute.mockResolvedValueOnce([[{ id_reserva: '90' }]]).mockResolvedValueOnce([[]]).mockResolvedValueOnce([[{ id_reserva_guia: '40' }]]);
  expect(await repo.booking('40', tx, true)).toEqual({ id_reserva_guia: '40' });
  expect(sql(1)).toMatch(/FROM tb_reserva WHERE id_reserva = \? FOR UPDATE/);
  expect(sql(2)).toMatch(/WHERE rg.id_reserva_guia = \? FOR UPDATE/);
  pool.execute.mockResolvedValueOnce([[]]);
  expect(await repo.booking('41')).toBeNull();
});
test('pendentes do mesmo dia, mudança de status e cancelamento em cascata', async () => {
  tx.execute.mockResolvedValueOnce([[{ id_reserva_guia: 41 }, { id_reserva_guia: 42 }]]);
  expect(await repo.pendingSameDay('3', '2099-01-01', '40', tx)).toEqual(['41', '42']);
  await repo.setStatus('40', 'CONFIRMADA', tx);
  expect(params(1)).toEqual(['CONFIRMADA', '40']);
  tx.execute.mockResolvedValueOnce([{ affectedRows: 1 }]);
  expect(await repo.cancelForReservation('90', tx)).toBe(1);
  expect(sql(2)).toMatch(/status IN \('PENDENTE','CONFIRMADA'\)/);
  tx.execute.mockResolvedValueOnce([{}]);
  expect(await repo.cancelForReservation('91', tx)).toBe(0);
});
test('listagens para cliente e guia', async () => {
  expect(await repo.forReservations([])).toEqual([]);
  expect(pool.execute).not.toHaveBeenCalled();
  pool.execute.mockResolvedValueOnce([[{ id_reserva: '90' }]]);
  expect(await repo.forReservations(['90', '91'])).toEqual([{ id_reserva: '90' }]);
  expect(pool.execute.mock.calls[0][0]).toMatch(/IN \(\?,\?\)/);
  expect(pool.execute.mock.calls[0][1]).toEqual(['90', '91']);
  pool.execute.mockResolvedValueOnce([[{ id_reserva_guia: '40' }]]);
  expect(await repo.forGuide('3')).toEqual([{ id_reserva_guia: '40' }]);
  expect(pool.execute.mock.calls[1][0]).toMatch(/WHERE rg.id_guia = \?/);
  expect(pool.execute.mock.calls[1][0]).not.toMatch(/cpf/i);
  pool.execute.mockResolvedValueOnce([[]]);
  expect(await repo.forReservation('90')).toBeNull();
  pool.execute.mockResolvedValueOnce([[{ status: 'CONFIRMADA' }]]);
  expect(await repo.forReservation('90')).toEqual({ status: 'CONFIRMADA' });
});
