'use strict';
// Consultas de leitura do pós-reserva: parâmetros sempre vinculados e colunas sem CPF.
jest.mock('../../src/config/database', () => ({ execute: jest.fn() }));
const pool = require('../../src/config/database');
const hotelReservations = require('../../src/repositories/hotel-reservations.repository');
const reservations = require('../../src/repositories/reservation.repository');
beforeEach(() => { jest.resetAllMocks(); pool.execute.mockResolvedValue([[]]); });

test('reservas do hotel: período por sobreposição, situação opcional, limite fixo e sem CPF', async () => {
  pool.execute.mockResolvedValue([[{ id_reserva: '1' }]]);
  expect(await hotelReservations.forHotel('3', { de: '2099-01-01', ate: '2099-01-31', status: null })).toEqual([{ id_reserva: '1' }]);
  const [sql, params] = pool.execute.mock.calls[0];
  expect(params).toEqual(['3', '2099-01-31', '2099-01-01']);
  expect(sql).toContain('q.id_hotel = ? AND r.checkin <= ? AND r.checkout >= ?');
  expect(sql).not.toContain('sr.codigo = ?');
  expect(sql).toContain(`LIMIT ${hotelReservations.MAX_ROWS}`);
  expect(sql).not.toMatch(/cpf|senha/i);
  await hotelReservations.forHotel("3 OR 1=1", { de: '2099-01-01', ate: '2099-01-31', status: 'CONFIRMADA' });
  expect(pool.execute.mock.calls[1][0]).toContain('AND sr.codigo = ?');
  expect(pool.execute.mock.calls[1][1]).toEqual(['3 OR 1=1', '2099-01-31', '2099-01-01', 'CONFIRMADA']);
  expect(pool.execute.mock.calls[1][0]).not.toContain('OR 1=1');
});

test('hospedagem da reserva e data do pagamento aprovado', async () => {
  expect(await reservations.stay('5')).toBeNull();
  pool.execute.mockResolvedValueOnce([[{ id_hotel: '3', nome: 'Hotel' }]]);
  expect(await reservations.stay('5')).toEqual({ id_hotel: '3', nome: 'Hotel' });
  expect(pool.execute.mock.calls[1][1]).toEqual(['5']);
  expect(pool.execute.mock.calls[1][0]).not.toMatch(/cpf/i);
  expect(await reservations.approvedAt('5')).toBeNull();
  pool.execute.mockResolvedValueOnce([[{ pago_em: '2099-01-02 10:00:00' }]]);
  expect(await reservations.approvedAt('5')).toBe('2099-01-02 10:00:00');
  expect(pool.execute.mock.calls[3][0]).toContain("s.codigo = 'APROVADO'");
});
