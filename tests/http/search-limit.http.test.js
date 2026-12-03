'use strict';
const request = require('supertest');
jest.mock('../../src/repositories/catalog.repository', () => ({ publicList: jest.fn(async () => []) }));
jest.mock('../../src/repositories/search.repository',()=>({candidates:jest.fn(async()=>[]),PAGE_SIZE:1000}));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/repositories/user.repository', () => ({ byId: jest.fn(async id => ({ id_usuario: String(id), tipo_usuario: 'CLIENTE', status: 'ATIVO', token_version: 0 })) }));
jest.mock('../../src/services/reservation.service', () => ({ create: jest.fn(async () => ({ id_reserva: '1' })) }));
const app = require('../../src/app');
const { signToken } = require('../../src/utils/security');
test('sugestões de destino têm limite de 60 por minuto por IP (429)', async () => {
  for (let i = 0; i < 60; i += 1) expect((await request(app).get('/api/v1/hoteis/destinos?q=ub')).status).toBe(200);
  const blocked = await request(app).get('/api/v1/hoteis/destinos?q=ub');
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('MUITAS_BUSCAS');
});

test('criação de reserva limita 10 por minuto por conta e mantém outra conta livre', async () => {
  const header = id => `Bearer ${signToken({ id_usuario: id, tipo_usuario: 'CLIENTE', token_version: 0 },true)}`;
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const body = { checkin: day(10), checkout: day(13), quantidade_hospedes: 2 };
  for (let i = 0; i < 10; i += 1) expect((await request(app).post('/api/v1/reservas').set('Authorization', header('31')).send(body)).status).toBe(201);
  const blocked = await request(app).post('/api/v1/reservas').set('Authorization', header('31')).send(body);
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('MUITAS_RESERVAS');
  expect((await request(app).post('/api/v1/reservas').set('Authorization', header('32')).send(body)).status).toBe(201);
});
