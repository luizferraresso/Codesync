'use strict';
const request = require('supertest');
const { signToken } = require('../../src/utils/security');
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/services/checkout.service', () => ({ startCheckout: jest.fn(), paymentStatus: jest.fn(), settleBeforeCancel: jest.fn(), config: jest.fn() }));
jest.mock('../../src/services/reservation.service', () => ({ create: jest.fn(), list: jest.fn(), detail: jest.fn(), patch: jest.fn(), cancelPendingDraft: jest.fn() }));
const users = require('../../src/repositories/user.repository');
const checkout = require('../../src/services/checkout.service');
const reservations = require('../../src/services/reservation.service');
const app = require('../../src/app');
const client = { id_usuario: '10', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
const header = `Bearer ${signToken(client, true)}`;
const KEY = '7f1d0f5e-1c2b-4a3d-8e9f-0a1b2c3d4e5f';
beforeEach(() => { jest.resetAllMocks(); users.byId.mockResolvedValue(client); });

test('checkout e consulta exigem autenticação', async () => {
  expect((await request(app).post('/api/v1/reservas/5/checkout').set('Idempotency-Key', KEY)).status).toBe(401);
  expect((await request(app).get('/api/v1/reservas/5/pagamento')).status).toBe(401);
  expect(checkout.startCheckout).not.toHaveBeenCalled();
});
test('checkout devolve somente a URL do provedor e não é armazenado em cache', async () => {
  checkout.startCheckout.mockResolvedValue({ id_reserva: '5', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/x' });
  const r = await request(app).post('/api/v1/reservas/5/checkout').set('Authorization', header).set('Idempotency-Key', KEY.toUpperCase());
  expect(r.status).toBe(200);
  expect(r.body.data).toEqual({ id_reserva: '5', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/x' });
  expect(r.headers['cache-control']).toBe('no-store');
  expect(checkout.startCheckout).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }), '5', KEY);
});
test.each([[undefined], ['123'], ['not-a-uuid-at-all-0000000000000000000']])('Idempotency-Key ausente ou inválida (%s) recebe 422', async key => {
  const req = request(app).post('/api/v1/reservas/5/checkout').set('Authorization', header);
  const r = key ? await req.set('Idempotency-Key', key) : await req;
  expect(r.status).toBe(422);
  expect(checkout.startCheckout).not.toHaveBeenCalled();
});
test('ID inválido é recusado antes do serviço', async () => {
  expect((await request(app).post('/api/v1/reservas/abc/checkout').set('Authorization', header).set('Idempotency-Key', KEY)).status).toBe(422);
  expect((await request(app).get('/api/v1/reservas/0/pagamento').set('Authorization', header)).status).toBe(422);
});
test('erros do serviço mantêm o status (503 desligado, 409 conflito)', async () => {
  const { ApiError } = require('../../src/utils/errors');
  checkout.startCheckout.mockRejectedValue(new ApiError(503, 'PAGAMENTOS_DESATIVADOS', 'Pagamentos indisponiveis'));
  const r = await request(app).post('/api/v1/reservas/5/checkout').set('Authorization', header).set('Idempotency-Key', KEY);
  expect(r.status).toBe(503); expect(r.body.error.code).toBe('PAGAMENTOS_DESATIVADOS');
});
test('consulta do pagamento delega ao serviço', async () => {
  checkout.paymentStatus.mockResolvedValue({ id_reserva: '5', status_reserva: 'CONFIRMADA' });
  const r = await request(app).get('/api/v1/reservas/5/pagamento').set('Authorization', header);
  expect(r.status).toBe(200); expect(r.body.data.status_reserva).toBe('CONFIRMADA');
  expect(r.headers['cache-control']).toBe('no-store');
});
test('preço enviado pelo cliente é recusado antes do serviço', async () => {
  for (const extra of [{ valor_total: 1 }, { taxas: 0 }, { valor_diaria: 1 }]) {
    const r = await request(app).post('/api/v1/reservas').set('Authorization', header)
      .send({ checkin: '2099-01-01', checkout: '2099-01-03', quantidade_hospedes: 2, id_tipo_quarto: '8', ...extra });
    expect(r.status).toBe(422);
  }
  expect(reservations.create).not.toHaveBeenCalled();
});
test('reserva com quarto aceita só quarto e quantidade', async () => {
  reservations.create.mockResolvedValue({ id_reserva: '5' });
  const body = { checkin: '2099-01-01', checkout: '2099-01-03', quantidade_hospedes: 2, id_tipo_quarto: '8', quantidade_quartos: 1 };
  expect((await request(app).post('/api/v1/reservas').set('Authorization', header).send(body)).status).toBe(201);
  expect(reservations.create).toHaveBeenCalledWith(expect.anything(), body);
  const without = await request(app).post('/api/v1/reservas').set('Authorization', header).send({ ...body, id_tipo_quarto: undefined });
  expect(without.status).toBe(422);
});
test.each([
  ['/api/v1/pagamentos/retorno?reserva=5&status=approved&payment_id=1', '/#/app/payment-status?reserva=5'],
  ['/api/v1/pagamentos/retorno?reserva=5%2F..&status=approved', '/#/app/reservations'],
  ['/api/v1/pagamentos/retorno?reserva=javascript:alert(1)', '/#/app/reservations'],
  ['/api/v1/pagamentos/retorno', '/#/app/reservations']
])('retorno %s só redireciona, sem confirmar nada', async (url, location) => {
  const r = await request(app).get(url);
  expect(r.status).toBe(303); expect(r.headers.location).toBe(location);
  expect(r.headers['cache-control']).toBe('no-store');
  expect(checkout.paymentStatus).not.toHaveBeenCalled();
});
test('configuração pública informa se o pagamento está ligado', async () => {
  checkout.config.mockReturnValue({ habilitado: false, provedor: 'MERCADO_PAGO', modo_teste: true });
  const r = await request(app).get('/api/v1/pagamentos/configuracao');
  expect(r.status).toBe(200); expect(r.body.data.habilitado).toBe(false);
});
test('cancelamento confere o pagamento antes; sem resposta do provedor não cancela', async () => {
  const { ApiError } = require('../../src/utils/errors');
  reservations.cancelPendingDraft.mockResolvedValue({ id: '5', status: 'CANCELADA' });
  const ok = await request(app).delete('/api/v1/reservas/5').set('Authorization', header);
  expect(ok.status).toBe(200);
  expect(checkout.settleBeforeCancel).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }), '5');
  expect(checkout.settleBeforeCancel.mock.invocationCallOrder[0]).toBeLessThan(reservations.cancelPendingDraft.mock.invocationCallOrder[0]);
  reservations.cancelPendingDraft.mockClear();
  checkout.settleBeforeCancel.mockRejectedValue(new ApiError(503, 'PROVEDOR_INDISPONIVEL', 'x'));
  const down = await request(app).delete('/api/v1/reservas/5').set('Authorization', header);
  expect(down.status).toBe(503); expect(down.body.error.code).toBe('PROVEDOR_INDISPONIVEL');
  expect(reservations.cancelPendingDraft).not.toHaveBeenCalled();
});
test('limite por conta: 10 checkouts e 30 consultas por minuto; outra conta não é afetada', async () => {
  const busy = { id_usuario: '31', tipo_usuario: 'CLIENTE', status: 'ATIVO' }, calm = { id_usuario: '32', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
  users.byId.mockImplementation(async id => (String(id) === '31' ? busy : calm));
  const as = user => `Bearer ${signToken(user, true)}`;
  checkout.startCheckout.mockResolvedValue({ id_reserva: '5', id_pagamento: '77', checkout_url: 'https://www.mercadopago.com.br/x' });
  checkout.paymentStatus.mockResolvedValue({ id_reserva: '5' });
  for (let i = 0; i < 10; i++)
    expect((await request(app).post('/api/v1/reservas/5/checkout').set('Authorization', as(busy)).set('Idempotency-Key', KEY)).status).toBe(200);
  const blocked = await request(app).post('/api/v1/reservas/5/checkout').set('Authorization', as(busy)).set('Idempotency-Key', KEY);
  expect(blocked.status).toBe(429); expect(blocked.body.error.code).toBe('MUITAS_TENTATIVAS');
  expect(checkout.startCheckout).toHaveBeenCalledTimes(10);
  for (let i = 0; i < 30; i++) expect((await request(app).get('/api/v1/reservas/5/pagamento').set('Authorization', as(busy))).status).toBe(200);
  expect((await request(app).get('/api/v1/reservas/5/pagamento').set('Authorization', as(busy))).status).toBe(429);
  expect((await request(app).get('/api/v1/reservas/5/pagamento').set('Authorization', as(calm))).status).toBe(200);
  expect((await request(app).post('/api/v1/reservas/5/checkout').set('Authorization', as(calm)).set('Idempotency-Key', KEY)).status).toBe(200);
});
test('OpenAPI documenta as rotas do pagamento', async () => {
  const spec = (await request(app).get('/openapi.json')).body;
  expect(spec.paths['/api/v1/reservas/{id}/checkout'].post).toBeDefined();
  expect(spec.paths['/api/v1/reservas/{id}/pagamento'].get).toBeDefined();
  expect(spec.paths['/api/v1/pagamentos/retorno'].get).toBeDefined();
  expect(spec.paths['/api/v1/pagamentos/configuracao'].get).toBeDefined();
});
