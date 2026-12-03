'use strict';
// GET /minhas-hospedagens/:hotelId/reservas: autenticação, perfil, vínculo com o hotel e privacidade.
const request = require('supertest');
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}), record: jest.fn(async () => {}) }));
jest.mock('../../src/repositories/professional.repository', () => ({
  ...jest.requireActual('../../src/repositories/professional.repository'), find: jest.fn(), managesHotel: jest.fn() }));
jest.mock('../../src/repositories/hotel-reservations.repository', () => ({ forHotel: jest.fn() }));
const users = require('../../src/repositories/user.repository');
const professional = require('../../src/repositories/professional.repository');
const repository = require('../../src/repositories/hotel-reservations.repository');
const { signToken } = require('../../src/utils/security');
const app = require('../../src/app');

const people = { 1: 'ADMIN', 2: 'CLIENTE', 3: 'GUIA', 4: 'GESTOR_HOSPEDAGEM', 5: 'GESTOR_HOSPEDAGEM' };
const auth = id => `Bearer ${signToken({ id_usuario: String(id), tipo_usuario: people[id] },true)}`;
const url = (hotel = '3', query = '') => `/api/v1/minhas-hospedagens/${hotel}/reservas${query}`;
const booking = (status, extra = {}) => ({ id_reserva: '40', codigo_confirmacao: 'HJ-X', checkin: '2099-03-10', checkout: '2099-03-12',
  quantidade_hospedes: 2, valor_total: '700.00', data_reserva: '2099-01-01 10:00:00', observacoes: null, status_codigo: status, quantidade: 1,
  id_tipo_quarto: '8', quarto_nome: 'Suíte', hospede_nome: 'Maria Souza', hospede_email: 'maria@example.com', hospede_telefone: '34999990000', ...extra });

beforeEach(() => {
  jest.resetAllMocks();
  users.byId.mockImplementation(async id => ({ id_usuario: String(id), tipo_usuario: people[id], status: 'ATIVO', token_version: 0 }));
  professional.find.mockImplementation(async (_type, id) => ({ id_hotel: id, nome: `Hotel ${id}` }));
  // Gestor 4 administra o hotel 3; gestor 5 administra o hotel 6.
  professional.managesHotel.mockImplementation(async (user, hotel) => (user === '4' && hotel === '3') || (user === '5' && hotel === '6'));
  repository.forHotel.mockResolvedValue([booking('CONFIRMADA'), booking('PENDENTE', { id_reserva: '41' })]);
});

test('exige autenticação', async () => {
  expect((await request(app).get(url())).status).toBe(401);
  expect(repository.forHotel).not.toHaveBeenCalled();
});

test('gestor vinculado vê as reservas do próprio hotel, sem cache e sem CPF', async () => {
  const r = await request(app).get(url('3', '?de=2099-03-01&ate=2099-03-31&status=CONFIRMADA')).set('Authorization', auth(4));
  expect(r.status).toBe(200);
  expect(r.headers['cache-control']).toBe('private, no-store');
  expect(repository.forHotel).toHaveBeenCalledWith('3', { de: '2099-03-01', ate: '2099-03-31', status: 'CONFIRMADA' });
  expect(r.body.data.items.map(i => i.hospede)).toEqual([
    { nome: 'Maria Souza', email: 'maria@example.com', telefone: '34999990000' }, { nome: 'Maria' }]);
  expect(JSON.stringify(r.body)).not.toMatch(/cpf/i);
});

test('gestor de outro hotel recebe 404 (cada gestor só vê o seu)', async () => {
  expect((await request(app).get(url('6')).set('Authorization', auth(4))).status).toBe(404);
  expect((await request(app).get(url('3')).set('Authorization', auth(5))).status).toBe(404);
  expect((await request(app).get(url('6')).set('Authorization', auth(5))).status).toBe(200);
  expect(repository.forHotel).toHaveBeenCalledTimes(1);
});

test('ADMIN vê qualquer hotel', async () => {
  expect((await request(app).get(url('6')).set('Authorization', auth(1))).status).toBe(200);
});

test.each([[2], [3]])('perfil sem acesso (usuário %s) recebe 403', async id => {
  expect((await request(app).get(url()).set('Authorization', auth(id))).status).toBe(403);
  expect(repository.forHotel).not.toHaveBeenCalled();
});

test.each([['/abc/reservas'], ['/0/reservas']])('id inválido %s responde 422', async path => {
  expect((await request(app).get(`/api/v1/minhas-hospedagens${path}`).set('Authorization', auth(4))).status).toBe(422);
});

test('filtro inválido responde 422', async () => {
  expect((await request(app).get(url('3', '?status=PAGA')).set('Authorization', auth(4))).status).toBe(422);
  expect((await request(app).get(url('3', '?de=2099-01-01&ate=2101-01-01')).set('Authorization', auth(4))).status).toBe(422);
});
