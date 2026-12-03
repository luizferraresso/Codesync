'use strict';
// Reservas do hotel para o gestor: vínculo, filtros e privacidade do hóspede (contatos só nas pagas, nunca CPF).
jest.mock('../../src/repositories/professional.repository', () => ({ find: jest.fn(), managesHotel: jest.fn() }));
jest.mock('../../src/repositories/hotel-reservations.repository', () => ({ forHotel: jest.fn() }));
const professional = require('../../src/repositories/professional.repository');
const repository = require('../../src/repositories/hotel-reservations.repository');
const service = require('../../src/services/hotel-reservations.service');

const manager = { id_usuario: '7', tipo_usuario: 'GESTOR_HOSPEDAGEM' };
const admin = { id_usuario: '1', tipo_usuario: 'ADMIN' };
const row = (extra = {}) => ({ id_reserva: '40', codigo_confirmacao: 'HJ-ABC', checkin: '2099-03-10', checkout: '2099-03-12', quantidade_hospedes: 2,
  valor_total: '700.00', data_reserva: '2099-01-01 10:00:00', observacoes: 'Chego tarde', status_codigo: 'CONFIRMADA', quantidade: 1,
  id_tipo_quarto: '8', quarto_nome: 'Suíte', hospede_nome: 'Maria Souza Lima', hospede_email: 'maria@example.com', hospede_telefone: '34999990000',
  cpf: 'CPF-FICTICIO-NAO-EXIBIR', ...extra });

beforeEach(() => {
  jest.resetAllMocks();
  professional.find.mockResolvedValue({ id_hotel: '3', nome: 'Hotel Demo', checkin_inicio: '14:00:00', checkout_fim: '12:00:00' });
  professional.managesHotel.mockResolvedValue(true);
  repository.forHotel.mockResolvedValue([]);
});

test('gestor vinculado lista com período padrão e sem filtro de situação', async () => {
  const result = await service.list(manager, '3', {});
  expect(professional.managesHotel).toHaveBeenCalledWith('7', '3');
  const [hotelId, period] = repository.forHotel.mock.calls[0];
  expect(hotelId).toBe('3');
  expect(period.status).toBeNull();
  expect(period.de < period.ate).toBe(true);
  expect(result.hotel).toEqual({ id_hotel: '3', nome: 'Hotel Demo', checkin_inicio: '14:00:00', checkout_fim: '12:00:00' });
  expect(result.items).toEqual([]);
});

test('gestor de outro hotel recebe 404 e a consulta não é feita', async () => {
  professional.managesHotel.mockResolvedValue(false);
  await expect(service.list(manager, '9', {})).rejects.toMatchObject({ status: 404 });
  expect(repository.forHotel).not.toHaveBeenCalled();
});

test('hotel inexistente responde 404 até para o ADMIN', async () => {
  professional.find.mockResolvedValue(null);
  await expect(service.list(admin, '99', {})).rejects.toMatchObject({ status: 404 });
});

test('ADMIN consulta qualquer hotel sem precisar de vínculo', async () => {
  await service.list(admin, '3', { status: 'PENDENTE' });
  expect(professional.managesHotel).not.toHaveBeenCalled();
  expect(repository.forHotel.mock.calls[0][1].status).toBe('PENDENTE');
});

test.each(['CLIENTE', 'GUIA', 'OPERADOR_SAC'])('perfil %s recebe 403', async tipo => {
  await expect(service.list({ id_usuario: '5', tipo_usuario: tipo }, '3', {})).rejects.toMatchObject({ status: 403 });
  expect(professional.find).not.toHaveBeenCalled();
});

test('reserva paga mostra contatos do hóspede; nunca CPF', async () => {
  repository.forHotel.mockResolvedValue([row()]);
  const { items } = await service.list(manager, '3', {});
  expect(items[0]).toMatchObject({ id_reserva: '40', pago: true, observacoes: 'Chego tarde',
    hospede: { nome: 'Maria Souza Lima', email: 'maria@example.com', telefone: '34999990000' },
    quartos: [{ id_tipo_quarto: '8', nome: 'Suíte', quantidade: 1 }] });
  expect(JSON.stringify(items)).not.toMatch(/cpf|CPF-FICTICIO/i);
});

test.each(['PENDENTE', 'CANCELADA', 'NAO_COMPARECEU'])('reserva %s mostra só o primeiro nome, sem contatos nem mensagem', async status => {
  repository.forHotel.mockResolvedValue([row({ status_codigo: status })]);
  const { items } = await service.list(manager, '3', {});
  expect(items[0].hospede).toEqual({ nome: 'Maria' });
  expect(items[0].observacoes).toBeNull();
  expect(JSON.stringify(items)).not.toMatch(/example\.com|34999990000/);
});

test('agrupa itens da mesma reserva e limita a 100 reservas', async () => {
  const rows = [row(), row({ id_tipo_quarto: '9', quarto_nome: 'Standard', quantidade: 2, hospede_nome: '' })];
  for (let i = 0; i < 120; i++) rows.push(row({ id_reserva: String(100 + i), status_codigo: 'PENDENTE', hospede_nome: null }));
  repository.forHotel.mockResolvedValue(rows);
  const { items, limite } = await service.list(manager, '3', {});
  expect(items).toHaveLength(100);
  expect(limite).toBe(100);
  expect(items[0].quartos).toHaveLength(2);
  expect(items[1].hospede.nome).toBe('Hóspede');
});

test.each([
  [{ de: '2099-02-30' }], [{ ate: 'amanha' }], [{ status: 'PAGA' }], [{ de: '2099-05-10', ate: '2099-05-01' }],
  [{ de: '2099-01-01', ate: '2100-06-01' }], [{ cpf: '1' }], [{ de: ['2099-01-01', '2099-01-02'] }]
])('filtro inválido %j responde 422 antes de consultar', async query => {
  await expect(service.list(manager, '3', query)).rejects.toMatchObject({ status: 422 });
  expect(professional.find).not.toHaveBeenCalled();
});

test('filtros explícitos são repassados', () => {
  expect(service.filters({ de: '2099-01-01', ate: '2099-01-31', status: '' })).toEqual({ de: '2099-01-01', ate: '2099-01-31', status: null });
  expect(service.filters({ de: '2099-01-01' }).ate).toBe('2099-07-30');
});
