'use strict';
// Montagem das rotas P1–P6: ordem, autenticação, validação de parâmetros e repasse ao serviço.
// As regras de negócio/transação são cobertas com MySQL real em docs/planos/p1/*.cjs.
const request = require('supertest');

jest.mock('../../src/repositories/user.repository');
jest.mock('../../src/config/database', () => ({ execute: jest.fn(), query: jest.fn(), getConnection: jest.fn() }));
jest.mock('../../src/services/domain-audit.service', () => ({ independent: jest.fn(async () => {}), record: jest.fn(async () => {}) }));
jest.mock('../../src/services/professional-workflow.service', () => {
  const ok = name => jest.fn(async (...args) => ({ chamada: name, args: args.slice(1) }));
  return Object.fromEntries(['listApplications', 'newApplication', 'getApplication', 'patchApplication', 'createRoom',
    'patchRoom', 'submitHotel', 'listHotels', 'getHotel', 'patchHotel', 'listRooms', 'patchGuide', 'submitGuide',
    'queue', 'adminDetail', 'adminPatch', 'decide'].map(name => [name, ok(name)]));
});
jest.mock('../../src/services/catalog.service', () => ({
  list: jest.fn(async () => []), get: jest.fn(), create: jest.fn(), patch: jest.fn(), deactivate: jest.fn(),
  me: jest.fn(async () => ({ id_guia: '7', dados: {}, versao: 1 }))
}));
jest.mock('../../src/services/password-recovery.service', () => ({
  requestRecovery: jest.fn(async () => ({ message: 'generica' })),
  resetPassword: jest.fn(async () => ({ message: 'ok' }))
}));

const users = require('../../src/repositories/user.repository');
const service = require('../../src/services/professional-workflow.service');
const catalog = require('../../src/services/catalog.service');
const { signToken } = require('../../src/utils/security');
const app = require('../../src/app');

const roles = { 1: 'ADMIN', 2: 'CLIENTE', 3: 'GUIA', 4: 'GESTOR_HOSPEDAGEM' };
const auth = id => ({ Authorization: `Bearer ${signToken({ id_usuario: String(id), token_version: 0 }, true)}` });

beforeEach(() => {
  jest.clearAllMocks();
  users.byId.mockImplementation(async id => roles[id]
    ? { id_usuario: String(id), tipo_usuario: roles[id], status: 'ATIVO', token_version: 0 } : null);
});

describe('rotas das áreas profissionais', () => {
  test.each([
    ['get', '/api/v1/solicitacoes-hospedagem'],
    ['post', '/api/v1/solicitacoes-hospedagem'],
    ['get', '/api/v1/minhas-hospedagens'],
    ['patch', '/api/v1/minhas-hospedagens/5/dados'],
    ['patch', '/api/v1/guias/me'],
    ['post', '/api/v1/guias/me/enviar'],
    ['get', '/api/v1/admin/cadastros'],
    ['post', '/api/v1/admin/cadastros/HOTEL/5/decisao']
  ])('%s %s exige autenticação', async (method, path) => {
    const res = await request(app)[method](path).send({});
    expect(res.status).toBe(401);
    expect(Object.values(service).every(fn => !fn.mock.calls.length)).toBe(true);
  });

  test('GET /guias/me usa a ficha própria e não a rota genérica /guias/:id', async () => {
    const res = await request(app).get('/api/v1/guias/me').set(auth(3));
    expect(res.status).toBe(200);
    expect(catalog.me).toHaveBeenCalledTimes(1);
    expect(catalog.get).not.toHaveBeenCalled();
  });

  test('GET /guias/me nega perfil diferente de GUIA', async () => {
    const res = await request(app).get('/api/v1/guias/me').set(auth(2));
    expect(res.status).toBe(403);
  });

  test('PATCH /guias/me chega ao serviço sem passar pela validação de ID numérico', async () => {
    const body = { versao_esperada: 1, alteracoes: { descricao: 'Nova apresentação' } };
    const res = await request(app).patch('/api/v1/guias/me').set(auth(3)).send(body);
    expect(res.status).toBe(200);
    expect(service.patchGuide).toHaveBeenCalledWith(expect.objectContaining({ tipo_usuario: 'GUIA' }), body);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  test('envio repassa a Idempotency-Key ao serviço', async () => {
    const key = '3f2b8c4e-9d1a-4b7c-8e2f-1a2b3c4d5e6f';
    const res = await request(app).post('/api/v1/minhas-hospedagens/9/enviar').set(auth(4))
      .set('Idempotency-Key', key).send({ versao_esperada: 2 });
    expect(res.status).toBe(200);
    expect(service.submitHotel).toHaveBeenCalledWith(expect.anything(), '9', { versao_esperada: 2 }, key);
  });

  test('solicitação nova responde 201 e rotas de solicitação marcam o contexto', async () => {
    const res = await request(app).post('/api/v1/solicitacoes-hospedagem').set(auth(2)).send({ hotel: { nome: 'Pousada' } });
    expect(res.status).toBe(201);
    await request(app).post('/api/v1/solicitacoes-hospedagem/3/quartos').set(auth(2)).send({ quarto: {} });
    expect(service.createRoom).toHaveBeenCalledWith(expect.anything(), '3', { quarto: {} }, true);
    await request(app).post('/api/v1/solicitacoes-hospedagem/3/enviar').set(auth(2)).send({ versao_esperada: 1 });
    expect(service.submitHotel).toHaveBeenLastCalledWith(expect.anything(), '3', { versao_esperada: 1 }, undefined, true);
  });

  test('IDs inválidos são recusados antes do serviço', async () => {
    const res = await request(app).get('/api/v1/minhas-hospedagens/abc').set(auth(4));
    expect(res.status).toBe(422);
    expect(service.getHotel).not.toHaveBeenCalled();
  });

  test('fila do ADMIN aceita filtros vazios (Todos/Todas)', async () => {
    const res = await request(app).get('/api/v1/admin/cadastros?tipo=&estado=&limit=20&offset=0').set(auth(1));
    expect(res.status).toBe(200);
    expect(service.queue).toHaveBeenCalledWith(expect.anything(), { tipo: undefined, estado: undefined, limit: 20, offset: 0 });
  });

  test('fila do ADMIN recusa estado desconhecido e domínio inválido', async () => {
    expect((await request(app).get('/api/v1/admin/cadastros?estado=PUBLICADO').set(auth(1))).status).toBe(422);
    expect((await request(app).get('/api/v1/admin/cadastros/QUARTO/1').set(auth(1))).status).toBe(422);
  });

  test('decisão e correção administrativa chegam ao serviço com domínio e ID', async () => {
    await request(app).patch('/api/v1/admin/cadastros/GUIA/8').set(auth(1)).send({ versao_esperada: 3, alteracoes: { nome: 'X' } });
    expect(service.adminPatch).toHaveBeenCalledWith(expect.anything(), 'GUIA', '8', { versao_esperada: 3, alteracoes: { nome: 'X' } });
    await request(app).post('/api/v1/admin/cadastros/HOTEL/4/decisao').set(auth(1)).send({ versao_esperada: 3, decisao: 'APROVADA' });
    expect(service.decide).toHaveBeenCalledWith(expect.anything(), 'HOTEL', '4', { versao_esperada: 3, decisao: 'APROVADA' }, undefined);
  });

  test('rotas antigas de aprovação de guia continuam disponíveis', async () => {
    const res = await request(app).get('/api/v1/admin/guias/pendentes').set(auth(2));
    expect(res.status).toBe(403);
  });
});

describe('recuperação de senha', () => {
  test('desabilitada por padrão responde 503 sem chamar o serviço', async () => {
    const recovery = require('../../src/services/password-recovery.service');
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'a@b.com' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('RECUPERACAO_DESABILITADA');
    expect(recovery.requestRecovery).not.toHaveBeenCalled();
  });

  test('rotas originais de /auth continuam montadas após o roteador de recuperação', async () => {
    // Corpo inválido: a validação do login responde antes de qualquer acesso ao banco.
    const res = await request(app).post('/api/v1/auth/login').send({});
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('DADOS_INVALIDOS');
  });
});
