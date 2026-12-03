'use strict';
// Arquivo próprio: o limite de cadastro é por IP e por hora, e o contador não pode vazar para outros testes.
const request = require('supertest');
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/services/auth.service', () => ({ register: jest.fn(), registerGuide: jest.fn(), authenticate: jest.fn(), changePassword: jest.fn() }));
const auth = require('../../src/services/auth.service');
const app = require('../../src/app');

const payload = { nome: 'Pessoa Teste', email: 'pessoa@example.test', cpf: '52998224725', senha: 'SenhaForte#2026' };

test('cadastro aceita no máximo 10 tentativas por hora por IP, somando cliente e guia', async () => {
  auth.register.mockResolvedValue({ id_usuario: '1' });
  auth.registerGuide.mockResolvedValue({ id_usuario: '2' });
  for (let i = 0; i < 5; i++) expect((await request(app).post('/api/v1/auth/register').send(payload)).status).toBe(201);
  for (let i = 0; i < 5; i++) {
    const r = await request(app).post('/api/v1/auth/register/guide').send({ ...payload, especialidade: 'Trilhas' });
    expect(r.status).not.toBe(429);
  }
  const blocked = await request(app).post('/api/v1/auth/register').send(payload);
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('MUITAS_TENTATIVAS');
  expect(auth.register).toHaveBeenCalledTimes(5);
});
