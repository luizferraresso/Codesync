'use strict';
// MySQL real + provedor simulado: transações, bloqueio da reserva, cliques concorrentes e confirmação duplicada.
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), PAYMENTS_ENABLED: true, MP_EXPECTED_LIVE_MODE: false }));
jest.mock('../../src/integrations/mercadopago.client', () => ({ createPreference: jest.fn(), searchPayments: jest.fn() }));
const request = require('supertest');
const { randomUUID } = require('crypto');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const mp = require('../../src/integrations/mercadopago.client');
const { hashPassword, signToken } = require('../../src/utils/security');
const run = process.env.RUN_DB_TESTS === '1';
const headers = user => ({ Authorization: `Bearer ${signToken(user,true)}` });
const nonce = `checkout-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
let owner, other, hotelId, roomId, hiddenRoomId;
const userIds = [], reservationIds = [];
let bookingDay = 0;
const booking = (extra = {}) => ({ checkin: `2099-03-${String(bookingDay).padStart(2, '0')}`, checkout: `2099-03-${String(bookingDay + 3).padStart(2, '0')}`, quantidade_hospedes: 3, id_tipo_quarto: roomId, quantidade_quartos: 2, ...extra });
const payment = (ref, extra = {}) => ({ id: `${Date.now()}${Math.floor(Math.random() * 1000)}`, status: 'approved', transaction_amount: 1503, currency_id: 'BRL',
  external_reference: ref, live_mode: false, collector_id: '1', payment_type_id: 'credit_card', date_approved: '2026-12-02T10:00:00.000-03:00', ...extra });
async function reserve(extra) {
  const r = await request(app).post('/api/v1/reservas').set(headers(owner)).send(booking(extra));
  expect(r.status).toBe(201); reservationIds.push(r.body.data.id_reserva); return r.body.data;
}
const checkout = (id, key = randomUUID(), user = owner) => request(app).post(`/api/v1/reservas/${id}/checkout`).set(headers(user)).set('Idempotency-Key', key);
const status = (id, user = owner) => request(app).get(`/api/v1/reservas/${id}/pagamento`).set(headers(user));
async function payments(id) {
  const [rows] = await pool.execute(`SELECT p.id_pagamento, s.codigo, p.transacao_externa_id, p.metodo FROM tb_pagamento p
    JOIN tb_status_pagamento s USING(id_status_pagamento) WHERE p.id_reserva=? ORDER BY p.id_pagamento`, [id]);
  return rows;
}

(run ? describe : describe.skip)('Reserva com pagamento (MySQL real, provedor simulado)', () => {
  beforeAll(async () => {
    const hash = await hashPassword('TesteCheckout#2026');
    for (const [suffix, cpf] of [['owner', '52998224725'], ['other', '11144477735']]) {
      const [r] = await pool.execute('INSERT INTO tb_usuario (nome,email,senha_hash,tipo_usuario,cpf) VALUES (?,?,?,?,?)',
        ['Checkout', `${nonce}-${suffix}@example.test`, hash, 'CLIENTE', cpf]);
      const user = { id_usuario: String(r.insertId), tipo_usuario: 'CLIENTE', token_version: 0 };
      userIds.push(user.id_usuario); if (suffix === 'owner') owner = user; else other = user;
    }
    const [hotel] = await pool.execute("INSERT INTO tb_hotel (nome,status,estado_publicacao) VALUES (?,'ATIVO','APROVADA')", [nonce]);
    hotelId = String(hotel.insertId);
    const [room] = await pool.execute(`INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao)
      VALUES (?,?,?,?,?,?,'DISPONIVEL','APROVADA')`, [hotelId, 'Suite Teste', 'SUITE', 2, '250.50', 3]);
    roomId = String(room.insertId);
    const [hidden] = await pool.execute(`INSERT INTO tb_tipo_quarto (id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao)
      VALUES (?,?,?,?,?,?,'DISPONIVEL','ENVIADA')`, [hotelId, 'Oculto', 'STANDARD', 2, '100.00', 3]);
    hiddenRoomId = String(hidden.insertId);
  });
  beforeEach(() => {
    bookingDay += 4;
    mp.createPreference.mockImplementation(async (_pref, key) => ({ id: `pref-${key}`, url: `https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=${key}` }));
    mp.searchPayments.mockResolvedValue([]);
  });
  afterAll(async () => {
    try {
      if (reservationIds.length) {
        await pool.query('DELETE h FROM tb_pagamento_status h JOIN tb_pagamento p USING(id_pagamento) WHERE p.id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_pagamento WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva_status WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_item_reserva WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva_contexto WHERE id_reserva IN (?)', [reservationIds]);
        await pool.query('DELETE FROM tb_reserva WHERE id_reserva IN (?)', [reservationIds]);
      }
      if (userIds.length) await pool.query('DELETE FROM tb_idempotencia_profissional WHERE actor_id IN (?)', [userIds]);
      if (hotelId) {
        await pool.execute('DELETE FROM tb_tipo_quarto WHERE id_hotel=?', [hotelId]);
        await pool.execute('DELETE FROM tb_hotel WHERE id_hotel=?', [hotelId]);
      }
      if (userIds.length) {
        await pool.query('DELETE FROM tb_log WHERE id_usuario IN (?)', [userIds]);
        await pool.query('DELETE FROM tb_usuario WHERE id_usuario IN (?)', [userIds]);
      }
    } finally { await pool.end(); }
  });

  test('reserva grava item e total calculado no servidor; preço do cliente e quarto oculto são recusados', async () => {
    const created = await reserve();
    expect(created.valor_total).toBe('1503.00');
    expect(created.itens).toEqual([expect.objectContaining({ id_tipo_quarto: roomId, quantidade: 2, valor_diaria: '250.50', valor_total: '1503.00' })]);
    expect((await request(app).post('/api/v1/reservas').set(headers(owner)).send({ ...booking(), valor_total: 1 })).status).toBe(422);
    expect((await request(app).post('/api/v1/reservas').set(headers(owner)).send(booking({ id_tipo_quarto: hiddenRoomId }))).status).toBe(404);
    expect((await request(app).post('/api/v1/reservas').set(headers(owner)).send(booking({ quantidade_hospedes: 5 }))).status).toBe(422);
  });

  test('cliques concorrentes geram uma única cobrança e uma única preferência', async () => {
    const created = await reserve();
    let release; const gate = new Promise(resolve => { release = resolve; });
    mp.createPreference.mockImplementationOnce(async (_pref, key) => { await gate; return { id: 'pref-1', url: `https://www.mercadopago.com.br/x?k=${key}` }; });
    const first = checkout(created.id_reserva).then(r => r);
    // Espera a primeira tentativa ficar registrada antes do segundo clique.
    for (let i = 0; i < 50 && !(await payments(created.id_reserva)).length; i++) await new Promise(r => setTimeout(r, 50));
    const second = await checkout(created.id_reserva);
    expect(second.status).toBe(409); expect(second.body.error.code).toBe('CHECKOUT_EM_ANDAMENTO');
    release();
    const done = await first;
    expect(done.status).toBe(200);
    const again = await checkout(created.id_reserva);
    expect(again.body.data.checkout_url).toBe(done.body.data.checkout_url);
    expect(mp.createPreference).toHaveBeenCalledTimes(1);
    expect(await payments(created.id_reserva)).toHaveLength(1);
    expect((await checkout(created.id_reserva, randomUUID(), other)).status).toBe(403);
    expect((await request(app).delete(`/api/v1/reservas/${created.id_reserva}`).set(headers(owner))).status).toBe(409);
  });

  test('aprovado conferido confirma pagamento e reserva uma única vez, mesmo com consultas simultâneas', async () => {
    const created = await reserve();
    const start = await checkout(created.id_reserva);
    const ref = `hj-pag-${start.body.data.id_pagamento}`;
    mp.searchPayments.mockResolvedValue([payment(ref)]);
    const results = await Promise.all([status(created.id_reserva), status(created.id_reserva), status(created.id_reserva)]);
    for (const r of results) expect(r.status).toBe(200);
    expect(results.every(r => r.body.data.pagamento.transacao_externa_id === undefined)).toBe(true);
    const final = await status(created.id_reserva);
    expect(final.body.data).toMatchObject({ status_reserva: 'CONFIRMADA', consulta: 'LOCAL', pagamento: { status: 'APROVADO', metodo: 'CARTAO_CREDITO' } });
    const [history] = await pool.execute(`SELECT s.codigo FROM tb_pagamento_status h JOIN tb_status_pagamento s USING(id_status_pagamento)
      WHERE h.id_pagamento=? ORDER BY h.id_pagamento_status`, [start.body.data.id_pagamento]);
    expect(history.map(h => h.codigo)).toEqual(['PENDENTE', 'APROVADO']);
    const [confirmations] = await pool.execute(`SELECT COUNT(*) AS total FROM tb_reserva_status h JOIN tb_status_reserva s USING(id_status_reserva)
      WHERE h.id_reserva=? AND s.codigo='CONFIRMADA'`, [created.id_reserva]);
    expect(Number(confirmations[0].total)).toBe(1);
    const [logs] = await pool.execute("SELECT evento FROM tb_log_reserva WHERE entidade_id_original=? AND evento='RESERVA_CONFIRMADA' AND resultado='SUCESSO'", [created.id_reserva]);
    expect(logs).toHaveLength(1);
    expect((await checkout(created.id_reserva)).status).toBe(409);
  });

  test('retorno adulterado e pagamento divergente não confirmam; recusado permite nova tentativa', async () => {
    const created = await reserve();
    const start = await checkout(created.id_reserva);
    const ref = `hj-pag-${start.body.data.id_pagamento}`;
    const back = await request(app).get(`/api/v1/pagamentos/retorno?reserva=${created.id_reserva}&status=approved&collection_status=approved&payment_id=1`);
    expect(back.status).toBe(303);
    mp.searchPayments.mockResolvedValue([payment(ref, { transaction_amount: 1 }), payment(ref, { currency_id: 'USD' }), payment(`${ref}0`)]);
    expect((await status(created.id_reserva)).body.data).toMatchObject({ status_reserva: 'PENDENTE', pagamento: { status: 'PENDENTE' } });
    mp.searchPayments.mockResolvedValue([payment(ref, { status: 'rejected', date_approved: null })]);
    expect((await status(created.id_reserva)).body.data).toMatchObject({ status_reserva: 'PENDENTE', pagamento: { status: 'RECUSADO' } });
    const retry = await checkout(created.id_reserva);
    expect(retry.status).toBe(200);
    expect(retry.body.data.id_pagamento).not.toBe(start.body.data.id_pagamento);
    expect((await payments(created.id_reserva)).map(p => p.codigo)).toEqual(['RECUSADO', 'PENDENTE']);
  });

  test('falha do provedor expira a tentativa e o cancelamento volta a ser permitido', async () => {
    const created = await reserve();
    const { ApiError } = require('../../src/utils/errors');
    mp.createPreference.mockRejectedValueOnce(new ApiError(502, 'PROVEDOR_TEMPO_ESGOTADO', 'tempo'));
    expect((await checkout(created.id_reserva)).status).toBe(502);
    expect((await payments(created.id_reserva)).map(p => p.codigo)).toEqual(['EXPIRADO']);
    expect((await request(app).delete(`/api/v1/reservas/${created.id_reserva}`).set(headers(owner))).status).toBe(200);
    expect((await checkout(created.id_reserva)).status).toBe(409);
  });

  // Usa a segunda conta: o limite de 10 checkouts por minuto é por conta e o titular já usa 9 neste arquivo.
  async function reserveAs(user) {
    const r = await request(app).post('/api/v1/reservas').set(headers(user)).send(booking());
    expect(r.status).toBe(201); reservationIds.push(r.body.data.id_reserva); return r.body.data;
  }
  test('pagamento aprovado depois na mesma preferência de uma tentativa RECUSADA confirma a reserva, sem segunda cobrança', async () => {
    const created = await reserveAs(other);
    const start = await checkout(created.id_reserva, randomUUID(), other);
    expect(start.status).toBe(200);
    const ref = `hj-pag-${start.body.data.id_pagamento}`;
    mp.searchPayments.mockResolvedValue([payment(ref, { status: 'rejected', date_approved: null })]);
    expect((await status(created.id_reserva, other)).body.data.pagamento.status).toBe('RECUSADO');
    // O comprador tentou de novo na mesma página do Mercado Pago e foi aprovado.
    mp.searchPayments.mockResolvedValue([payment(ref, { id: '901', status: 'rejected', date_approved: null }), payment(ref)]);
    const retry = await checkout(created.id_reserva, randomUUID(), other);
    expect(retry.status).toBe(409); expect(retry.body.error.code).toBe('RESERVA_NAO_PENDENTE');
    expect(mp.createPreference).toHaveBeenCalledTimes(1);
    expect((await payments(created.id_reserva)).map(p => p.codigo)).toEqual(['APROVADO']);
    expect((await status(created.id_reserva, other)).body.data).toMatchObject({ status_reserva: 'CONFIRMADA', pagamento: { status: 'APROVADO' } });
  });

  test('link vencido sem pagamento expira na tentativa de cancelar e libera o cancelamento', async () => {
    const created = await reserveAs(other);
    const start = await checkout(created.id_reserva, randomUUID(), other);
    expect(start.status).toBe(200);
    expect((await request(app).delete(`/api/v1/reservas/${created.id_reserva}`).set(headers(other))).status).toBe(409);
    // Simula o vencimento: a validade do link fica 10 minutos no passado.
    await pool.execute(`UPDATE tb_idempotencia_profissional SET result=JSON_SET(result,'$.expira_em',?) WHERE actor_id=? AND operation=?`,
      [new Date(Date.now() - 10 * 60000).toISOString(), other.id_usuario, `RESERVA_CHECKOUT:${created.id_reserva}`]);
    const cancel = await request(app).delete(`/api/v1/reservas/${created.id_reserva}`).set(headers(other));
    expect(cancel.status).toBe(200);
    expect((await payments(created.id_reserva)).map(p => p.codigo)).toEqual(['EXPIRADO']);
  });
});
