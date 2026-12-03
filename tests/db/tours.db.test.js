'use strict';
// MySQL real + Mercado Pago simulado: passeio com guia (solicitação, aceite concorrente, recusa automática,
// IDOR, rollback, cascata no cancelamento e confirmação pelo pagamento).
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), PAYMENTS_ENABLED: true, MP_EXPECTED_LIVE_MODE: false }));
jest.mock('../../src/integrations/mercadopago.client', () => ({ createPreference: jest.fn(), searchPayments: jest.fn() }));
const request = require('supertest');
const { randomUUID } = require('crypto');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const mp = require('../../src/integrations/mercadopago.client');
const audit = require('../../src/services/domain-audit.service');
const { hashPassword, signToken } = require('../../src/utils/security');
const run = process.env.RUN_DB_TESTS === '1';
const headers = user => ({ Authorization: `Bearer ${signToken(user,true)}` });
const nonce = `tour-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
// CPFs válidos gerados para o teste (removidos no fim).
function cpf(seed) {
  const base = String(100000000 + ((Date.now() + seed * 7919) % 800000000)).slice(0, 9).split('').map(Number);
  for (const size of [9, 10]) {
    const sum = base.slice(0, size).reduce((acc, n, i) => acc + n * (size + 1 - i), 0);
    base.push(((sum * 10) % 11) % 10);
  }
  return base.join('');
}
const users = {}, userIds = [], reservationIds = [], guideIds = [];
let guideId, externalId;

async function user(name, tipo, seed) {
  const [r] = await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf,telefone) VALUES (?,?,?,?,?,?)',
    [`${name} Teste`, `${nonce}-${name}@example.test`, users.hash, tipo, cpf(seed), '11999990000']);
  const value = { id_usuario: String(r.insertId), tipo_usuario: tipo, token_version: 0 };
  userIds.push(value.id_usuario);
  return value;
}
async function guide(owner, extra = {}) {
  const row = { tipo_guia: 'INTERNO', status_aprovacao: 'APROVADO', estado_publicacao: 'APROVADA', valor_diaria: '180.50', ...extra };
  const [r] = await pool.execute(`INSERT INTO tb_guia (id_usuario,nome,tipo_guia,status,status_aprovacao,estado_publicacao,valor_diaria)
    VALUES (?,?,?,'ATIVO',?,?,?)`, [owner?.id_usuario ?? null, `Guia ${nonce}`, row.tipo_guia, row.status_aprovacao, row.estado_publicacao, row.valor_diaria]);
  guideIds.push(String(r.insertId));
  return String(r.insertId);
}
const ask = (who, extra = {}, key = randomUUID()) => request(app).post('/api/v1/passeios').set(headers(who)).set('Idempotency-Key', key)
  .send({ id_guia: guideId, data_servico: day(10), quantidade_pessoas: 2, ...extra });
async function requested(who, extra) {
  const r = await ask(who, extra);
  expect(r.status).toBe(201);
  reservationIds.push(r.body.data.id_reserva);
  return r.body.data;
}
const act = (who, id, action) => request(app).post(`/api/v1/guias/me/contratacoes/${id}/${action}`).set(headers(who));
async function row(reservaId) {
  const [rows] = await pool.execute(`SELECT rg.status, s.codigo AS reserva FROM tb_reserva_guia rg JOIN tb_reserva r USING(id_reserva)
    JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva WHERE rg.id_reserva=?`, [reservaId]);
  return rows[0];
}

(run ? describe : describe.skip)('Passeio com guia (MySQL real, provedor simulado)', () => {
  beforeAll(async () => {
    users.hash = await hashPassword('TestePasseio#2026');
    users.guide = await user('guia', 'GUIA', 1);
    users.otherGuide = await user('outroguia', 'GUIA', 2);
    users.a = await user('ana', 'CLIENTE', 3);
    users.b = await user('bruno', 'CLIENTE', 4);
    users.c = await user('carla', 'CLIENTE', 5);
    guideId = await guide(users.guide);
    await guide(users.otherGuide);
    externalId = await guide(null, { tipo_guia: 'EXTERNO' });
  });
  beforeEach(() => {
    mp.createPreference.mockImplementation(async (_pref, key) => ({ id: `pref-${key}`, url: `https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=${key}` }));
    mp.searchPayments.mockResolvedValue([]);
  });
  afterAll(async () => {
    try {
      if (reservationIds.length) {
        await pool.query('DELETE h FROM tb_pagamento_status h JOIN tb_pagamento p USING(id_pagamento) WHERE p.id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_pagamento WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva_guia WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva_status WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva_contexto WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva WHERE id_reserva IN (?)', [reservationIds]);
      }
      if (guideIds.length) await pool.query('DELETE FROM tb_guia WHERE id_guia IN (?)', [guideIds]);
      if (userIds.length) {
        await pool.query('DELETE FROM tb_idempotencia_profissional WHERE actor_id IN (?)', [userIds]);
        await pool.query('DELETE FROM tb_log WHERE id_usuario IN (?)', [userIds]);
        await pool.query('DELETE FROM tb_usuario WHERE id_usuario IN (?)', [userIds]);
      }
    } finally { await pool.end(); }
  });

  test('solicitação cria a reserva do passeio com a diária do guia, auditada; repetição com a mesma chave não duplica', async () => {
    const key = randomUUID();
    const first = await ask(users.a, { data_servico: day(5) }, key);
    expect(first.status).toBe(201);
    reservationIds.push(first.body.data.id_reserva);
    expect(first.body.data).toMatchObject({ status_codigo: 'PENDENTE', valor_total: '180.50', checkin: day(5), checkout: day(6), quantidade_hospedes: 2,
      passeio: { id_guia: guideId, situacao: 'AGUARDANDO_ACEITE', valor: '180.50', contato_guia: null } });
    const again = await ask(users.a, { data_servico: day(5) }, key);
    expect(again.body.data.id_reserva).toBe(first.body.data.id_reserva);
    expect((await ask(users.a, { data_servico: day(6) }, key)).status).toBe(409);
    const [logs] = await pool.execute("SELECT COUNT(*) AS total FROM tb_log_reserva WHERE entidade_id_original=? AND evento='PASSEIO_SOLICITADO' AND resultado='SUCESSO'",
      [first.body.data.id_reserva]);
    expect(Number(logs[0].total)).toBe(1);
    // Preço do cliente, guia externo e o próprio guia são recusados.
    expect((await ask(users.a, { valor: 1 })).status).toBe(422);
    expect((await ask(users.a, { id_guia: externalId })).status).toBe(404);
    expect((await ask(users.guide)).status).toBe(422);
  });

  test('IDOR: outro cliente não vê a reserva; cliente e outro guia não respondem; checkout só depois do aceite', async () => {
    const created = await requested(users.a, { data_servico: day(7) });
    const id = created.passeio.id_contratacao;
    expect((await request(app).get(`/api/v1/reservas/${created.id_reserva}`).set(headers(users.b))).status).toBe(403);
    expect((await act(users.a, id, 'aceitar')).status).toBe(403);
    expect((await act(users.otherGuide, id, 'aceitar')).status).toBe(404);
    const otherList = await request(app).get('/api/v1/guias/me/contratacoes').set(headers(users.otherGuide));
    expect(otherList.body.data.find(item => item.id_contratacao === id)).toBeUndefined();
    const early = await request(app).post(`/api/v1/reservas/${created.id_reserva}/checkout`).set(headers(users.a)).set('Idempotency-Key', randomUUID());
    expect(early.status).toBe(409);
    expect(mp.createPreference).not.toHaveBeenCalled();
    // Antes do pagamento, o guia vê só o primeiro nome do cliente.
    const list = await request(app).get('/api/v1/guias/me/contratacoes').set(headers(users.guide));
    expect(list.body.data.find(item => item.id_contratacao === id).cliente).toEqual({ nome: 'ana' });
  });

  test('aceites concorrentes no mesmo guia e dia: um confirma, o outro é recusado; o dia fica ocupado', async () => {
    const a = await requested(users.a, { data_servico: day(12) });
    const b = await requested(users.b, { data_servico: day(12) });
    const c = await requested(users.c, { data_servico: day(12) });
    const results = await Promise.all([act(users.guide, a.passeio.id_contratacao, 'aceitar'), act(users.guide, b.passeio.id_contratacao, 'aceitar')]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    const states = [await row(a.id_reserva), await row(b.id_reserva), await row(c.id_reserva)];
    expect(states.filter(s => s.status === 'CONFIRMADA')).toHaveLength(1);
    // A terceira, sem aceite, foi recusada automaticamente junto com a perdedora.
    expect(states.filter(s => s.status === 'CANCELADA' && s.reserva === 'CANCELADA')).toHaveLength(2);
    const blocked = await ask(users.c, { data_servico: day(12) });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.code || blocked.body.code).toBe('GUIA_OCUPADO');
  });

  test('solicitações simultâneas do mesmo cliente para o mesmo guia e dia: só uma é criada', async () => {
    const results = await Promise.all([ask(users.b, { data_servico: day(14) }), ask(users.b, { data_servico: day(14) })]);
    for (const r of results) if (r.status === 201) reservationIds.push(r.body.data.id_reserva);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  });

  test('falha na auditoria desfaz a solicitação inteira (nenhuma reserva ou contratação fica gravada)', async () => {
    const [[before]] = await pool.execute('SELECT COUNT(*) AS total FROM tb_reserva WHERE id_usuario=?', [users.c.id_usuario]);
    const spy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('auditoria fora'));
    const r = await ask(users.c, { data_servico: day(20) });
    spy.mockRestore();
    expect(r.status).toBeGreaterThanOrEqual(500);
    const [[after]] = await pool.execute('SELECT COUNT(*) AS total FROM tb_reserva WHERE id_usuario=?', [users.c.id_usuario]);
    expect(Number(after.total)).toBe(Number(before.total));
    const [orphans] = await pool.execute(`SELECT 1 FROM tb_reserva_guia rg LEFT JOIN tb_reserva r USING(id_reserva)
      WHERE rg.id_guia=? AND rg.data_servico=?`, [guideId, day(20)]);
    expect(orphans).toHaveLength(0);
  });

  test('recusa, cancelamento pelo cliente e liberação pelo guia devolvem o dia', async () => {
    const refused = await requested(users.a, { data_servico: day(15) });
    expect((await act(users.guide, refused.passeio.id_contratacao, 'recusar')).status).toBe(200);
    expect(await row(refused.id_reserva)).toEqual({ status: 'CANCELADA', reserva: 'CANCELADA' });
    const cancelled = await requested(users.a, { data_servico: day(16) });
    expect((await request(app).delete(`/api/v1/reservas/${cancelled.id_reserva}`).set(headers(users.a))).status).toBe(200);
    expect(await row(cancelled.id_reserva)).toEqual({ status: 'CANCELADA', reserva: 'CANCELADA' });
    expect((await act(users.guide, cancelled.passeio.id_contratacao, 'aceitar')).status).toBe(409);
    const released = await requested(users.a, { data_servico: day(17) });
    expect((await act(users.guide, released.passeio.id_contratacao, 'aceitar')).status).toBe(200);
    expect((await act(users.guide, released.passeio.id_contratacao, 'liberar')).status).toBe(200);
    expect(await row(released.id_reserva)).toEqual({ status: 'CANCELADA', reserva: 'CANCELADA' });
    await requested(users.b, { data_servico: day(17) });
  });

  test('pagamento aprovado confirma o passeio; contatos liberados; guia não libera passeio pago', async () => {
    const created = await requested(users.b, { data_servico: day(25), quantidade_pessoas: 3 });
    const id = created.passeio.id_contratacao;
    expect((await act(users.guide, id, 'aceitar')).body.data).toMatchObject({ situacao: 'AGUARDANDO_PAGAMENTO' });
    const start = await request(app).post(`/api/v1/reservas/${created.id_reserva}/checkout`).set(headers(users.b)).set('Idempotency-Key', randomUUID());
    expect(start.status).toBe(200);
    expect(mp.createPreference.mock.calls.at(-1)[0].items[0]).toMatchObject({ unit_price: 180.5, title: expect.stringContaining('Passeio') });
    // Com tentativa de pagamento aberta o guia já não pode liberar a data.
    expect((await act(users.guide, id, 'liberar')).status).toBe(409);
    const ref = `hj-pag-${start.body.data.id_pagamento}`;
    mp.searchPayments.mockResolvedValue([{ id: `${Date.now()}9`, status: 'approved', transaction_amount: 180.5, currency_id: 'BRL', external_reference: ref,
      live_mode: false, collector_id: '1', payment_type_id: 'credit_card', date_approved: '2026-12-03T10:00:00.000-03:00' }]);
    const paid = await request(app).get(`/api/v1/reservas/${created.id_reserva}/pagamento`).set(headers(users.b));
    expect(paid.body.data.status_reserva).toBe('CONFIRMADA');
    const detail = await request(app).get(`/api/v1/reservas/${created.id_reserva}`).set(headers(users.b));
    expect(detail.body.data.passeio).toMatchObject({ situacao: 'PAGA', contato_guia: { email: `${nonce}-guia@example.test`, telefone: '11999990000' } });
    const list = await request(app).get('/api/v1/guias/me/contratacoes').set(headers(users.guide));
    expect(list.body.data.find(item => item.id_contratacao === id)).toMatchObject({ situacao: 'PAGA', pessoas: 3,
      cliente: { nome: 'bruno Teste', email: `${nonce}-bruno@example.test` } });
    const release = await act(users.guide, id, 'liberar');
    expect(release.status).toBe(409);
    expect((await request(app).delete(`/api/v1/reservas/${created.id_reserva}`).set(headers(users.b))).status).toBe(409);
  });

  test('limite de solicitações pendentes por cliente', async () => {
    const [[pending]] = await pool.execute(`SELECT COUNT(*) AS total FROM tb_reserva_guia rg JOIN tb_reserva r USING(id_reserva)
      JOIN tb_status_reserva s ON s.id_status_reserva=r.id_status_reserva WHERE r.id_usuario=? AND rg.status='PENDENTE' AND s.codigo='PENDENTE' AND rg.data_servico > ?`, [users.c.id_usuario, day(0)]);
    for (let i = Number(pending.total); i < 5; i += 1) await requested(users.c, { data_servico: day(40 + i) });
    const over = await ask(users.c, { data_servico: day(60) });
    expect(over.status).toBe(409);
    expect(over.body.error?.code || over.body.code).toBe('LIMITE_SOLICITACOES');
  });
});
