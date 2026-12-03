'use strict';
const request = require('supertest');
const { signToken } = require('../../src/utils/security');
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/services/favorite.service', () => ({ list: jest.fn(), add: jest.fn(), remove: jest.fn() }));
const users = require('../../src/repositories/user.repository');
const favorites = require('../../src/services/favorite.service');
const app = require('../../src/app');
const client = { id_usuario: '10', tipo_usuario: 'CLIENTE', status: 'ATIVO' };
const header = `Bearer ${signToken(client, true)}`;
beforeEach(() => {
  jest.resetAllMocks();
  users.byId.mockResolvedValue(client);
});

test('favoritos exigem autenticação', async () => {
  expect((await request(app).get('/api/v1/favoritos')).status).toBe(401);
  expect((await request(app).put('/api/v1/favoritos/7')).status).toBe(401);
  expect(favorites.list).not.toHaveBeenCalled();
});
test('lista, favorita e remove usando a conta do token', async () => {
  favorites.list.mockResolvedValue([{ id_hotel: '7', data_adicao: '2026-12-02T10:00:00.000Z' }]);
  favorites.add.mockResolvedValue({ id_hotel: '7', favorito: true });
  favorites.remove.mockResolvedValue({ id_hotel: '7', favorito: false });
  const list = await request(app).get('/api/v1/favoritos').set('Authorization', header);
  expect(list.status).toBe(200);
  expect(list.body.data).toEqual([{ id_hotel: '7', data_adicao: '2026-12-02T10:00:00.000Z' }]);
  const add = await request(app).put('/api/v1/favoritos/7').set('Authorization', header);
  expect(add.body.data).toEqual({ id_hotel: '7', favorito: true });
  expect(favorites.add).toHaveBeenCalledWith(expect.objectContaining({ id_usuario: '10' }), '7');
  const remove = await request(app).delete('/api/v1/favoritos/7').set('Authorization', header);
  expect(remove.body.data).toEqual({ id_hotel: '7', favorito: false });
});
test.each(['0', 'abc', '-1'])('ID de hospedagem inválido (%s) é recusado antes do serviço', async id => {
  const r = await request(app).put(`/api/v1/favoritos/${id}`).set('Authorization', header);
  expect(r.status).toBe(422);
  expect(favorites.add).not.toHaveBeenCalled();
});
test('documentação OpenAPI publica as rotas de favoritos', async () => {
  const spec = (await request(app).get('/openapi.json')).body;
  expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/api/v1/favoritos', '/api/v1/favoritos/{hotelId}']));
});
