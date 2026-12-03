'use strict';
// Rotas do passeio com guia: autenticação, validação (sem preço do cliente), Idempotency-Key e delegação.
const request = require('supertest');
const { signToken } = require('../../src/utils/security');
const { ApiError } = require('../../src/utils/errors');
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/services/tour.service', () => ({ request: jest.fn(), accept: jest.fn(), refuse: jest.fn(), release: jest.fn(), listForGuide: jest.fn() }));
const users = require('../../src/repositories/user.repository');
const tours = require('../../src/services/tour.service');
const app = require('../../src/app');
const client = { id_usuario: '10', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
const guide = { id_usuario: '20', tipo_usuario: 'GUIA', status: 'ATIVO' };
const auth = user => `Bearer ${signToken(user, true)}`;
const KEY = '7f1d0f5e-1c2b-4a3d-8e9f-0a1b2c3d4e5f';
const body = (extra = {}) => ({ id_guia: '3', data_servico: '2099-05-10', quantidade_pessoas: 2, horario_inicio: '09:00', horario_fim: '12:00', ...extra });
beforeEach(() => { jest.resetAllMocks(); users.byId.mockImplementation(async id => (id === '20' ? guide : client)); });

test('todas as rotas exigem autenticação', async () => {
  expect((await request(app).post('/api/v1/passeios').set('Idempotency-Key', KEY).send(body())).status).toBe(401);
  expect((await request(app).get('/api/v1/guias/me/contratacoes')).status).toBe(401);
  for (const action of ['aceitar', 'recusar', 'liberar'])
    expect((await request(app).post(`/api/v1/guias/me/contratacoes/5/${action}`)).status).toBe(401);
  expect(tours.request).not.toHaveBeenCalled();
});
test('solicitação devolve 201, sem cache, com a chave normalizada', async () => {
  tours.request.mockResolvedValue({ id_reserva: '90', valor_total: '180.50' });
  const r = await request(app).post('/api/v1/passeios').set('Authorization', auth(client)).set('Idempotency-Key', KEY.toUpperCase()).send(body());
  expect(r.status).toBe(201);
  expect(r.body.data).toEqual({ id_reserva: '90', valor_total: '180.50' });
  expect(r.headers['cache-control']).toBe('private, no-store');
  expect(tours.request).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }), body(), KEY);
});
test.each([
  ['preço enviado pelo cliente', body({ valor: 1 })],
  ['sem guia', body({ id_guia: undefined })],
  ['data inválida', body({ data_servico: '2099-02-30' })],
  ['pessoas acima do limite', body({ quantidade_pessoas: 51 })],
  ['horário invertido', body({ horario_inicio: '12:00', horario_fim: '09:00' })],
  ['horário mal formatado', body({ horario_inicio: '9h' })]
])('corpo inválido (%s) responde 422 antes do serviço', async (_name, payload) => {
  const r = await request(app).post('/api/v1/passeios').set('Authorization', auth(client)).set('Idempotency-Key', KEY).send(payload);
  expect(r.status).toBe(422);
  expect(tours.request).not.toHaveBeenCalled();
});
test('Idempotency-Key ausente ou inválida responde 422', async () => {
  expect((await request(app).post('/api/v1/passeios').set('Authorization', auth(client)).send(body())).status).toBe(422);
  expect((await request(app).post('/api/v1/passeios').set('Authorization', auth(client)).set('Idempotency-Key', 'x').send(body())).status).toBe(422);
  expect(tours.request).not.toHaveBeenCalled();
});
test('área do guia lista e responde às próprias contratações', async () => {
  tours.listForGuide.mockResolvedValue([{ id_contratacao: '5' }]);
  const list = await request(app).get('/api/v1/guias/me/contratacoes').set('Authorization', auth(guide));
  expect(list.status).toBe(200);
  expect(list.body.data).toEqual([{ id_contratacao: '5' }]);
  for (const [action, fn] of [['aceitar', tours.accept], ['recusar', tours.refuse], ['liberar', tours.release]]) {
    fn.mockResolvedValue({ id_contratacao: '5' });
    const r = await request(app).post(`/api/v1/guias/me/contratacoes/5/${action}`).set('Authorization', auth(guide));
    expect(r.status).toBe(200);
    expect(fn).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '20' }), '5');
  }
});
test('ID inválido é recusado antes do serviço', async () => {
  expect((await request(app).post('/api/v1/guias/me/contratacoes/abc/aceitar').set('Authorization', auth(guide))).status).toBe(422);
  expect(tours.accept).not.toHaveBeenCalled();
});
test('erros do serviço mantêm o status (403, 404, 409)', async () => {
  tours.listForGuide.mockRejectedValue(new ApiError(403, 'ACESSO_NEGADO', 'x'));
  expect((await request(app).get('/api/v1/guias/me/contratacoes').set('Authorization', auth(client))).status).toBe(403);
  tours.accept.mockRejectedValue(new ApiError(404, 'NAO_ENCONTRADO', 'x'));
  expect((await request(app).post('/api/v1/guias/me/contratacoes/5/aceitar').set('Authorization', auth(guide))).status).toBe(404);
  tours.request.mockRejectedValue(new ApiError(409, 'GUIA_OCUPADO', 'Ocupado'));
  const r = await request(app).post('/api/v1/passeios').set('Authorization', auth(client)).set('Idempotency-Key', KEY).send(body());
  expect(r.status).toBe(409);
  expect(r.body.error?.code || r.body.code).toBe('GUIA_OCUPADO');
});
test('GET /guias/:id continua no catálogo público (a rota da área do guia não o captura)', async () => {
  const r = await request(app).get('/api/v1/guias/me/contratacoes/5');
  expect(r.status).not.toBe(500);
  expect(tours.listForGuide).not.toHaveBeenCalled();
});
test('Swagger documenta as rotas do passeio', async () => {
  const spec = (await request(app).get('/openapi.json')).body;
  expect(spec.paths['/api/v1/passeios'].post).toBeDefined();
  expect(spec.paths['/api/v1/guias/me/contratacoes'].get).toBeDefined();
  for (const action of ['aceitar', 'recusar', 'liberar']) expect(spec.paths[`/api/v1/guias/me/contratacoes/{id}/${action}`].post).toBeDefined();
});
