'use strict';
// Arquivo próprio: os contadores de limite são por processo e não podem vazar para outros testes.
const request = require('supertest');
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}) }));
jest.mock('../../src/services/auth.service', () => ({ register: jest.fn(), registerGuide: jest.fn(), authenticate: jest.fn(), changePassword: jest.fn() }));
jest.mock('../../src/services/mfa.service', () => ({ verify: jest.fn(), begin: jest.fn(), auditFailure: jest.fn() }));
const auth = require('../../src/services/auth.service');
const mfa = require('../../src/services/mfa.service');
const app = require('../../src/app');

const challenge = 'a'.repeat(43);
const login = email => request(app).post('/api/v1/auth/login').send({ email, senha: 'SenhaForte#2026' });

beforeEach(() => {
  auth.authenticate.mockResolvedValue({ mfaRequired: true, challenge, expiresIn: 300 });
  mfa.verify.mockResolvedValue({ token: 'jwt', token_type: 'Bearer', expires_in: '1h', user: { id_usuario: '1' } });
});

test('turma no mesmo IP faz login em duas etapas sem bloquear umas às outras', async () => {
  // 30 pessoas atrás do mesmo Wi-Fi: login + código = 60 requisições de autenticação.
  for (let i = 0; i < 30; i++) {
    expect((await login(`aluno${i}@example.test`)).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/verify-2fa').send({ challenge, code: '123456' })).status).toBe(200);
  }
});

test('senha errada na mesma conta é limitada a 10 tentativas por IP, sem afetar outra conta', async () => {
  for (let i = 0; i < 10; i++) expect((await login('Alvo@Example.test')).status).toBe(200);
  // Maiúsculas e espaços não abrem um contador novo.
  const blocked = await login(' alvo@example.test ');
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('MUITAS_TENTATIVAS');
  expect((await login('outra@example.test')).status).toBe(200);
});
