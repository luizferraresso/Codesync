'use strict';
// Checkout Pro do Mercado Pago (modo de teste), sem webhook: a confirmação é feita
// por consulta ativa ao provedor. Parâmetros da URL de retorno nunca confirmam nada.
const crypto = require('crypto');
const env = require('../config/env');
const pool = require('../config/database');
const context = require('../audit/context');
const transaction = require('../audit/transaction');
const audit = require('./domain-audit.service');
const reservations = require('../repositories/reservation.repository');
const mercadopago = require('../integrations/mercadopago.client');
const { ApiError, fail } = require('../utils/errors');
const logger = require('../utils/logger');

const REF_PREFIX = 'hj-pag-';
const IN_PROGRESS_MS = 60000;
const operation = reservaId => `RESERVA_CHECKOUT:${reservaId}`;
const reference = pagamentoId => REF_PREFIX + pagamentoId;
const fingerprint = reservaId => crypto.createHash('sha256').update(`checkout:${reservaId}`).digest();
const parse = value => (typeof value === 'string' ? JSON.parse(value) : value) || {};
const same = (a, b) => String(a) === String(b);

function cents(value) {
  const text = typeof value === 'number' ? value.toFixed(2) : String(value);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

// Mesmo padrão das áreas profissionais: sucesso auditado na transação; falha em transação independente.
async function write(user, facts, fn) {
  context.setActor(user);
  try { return await transaction.run(tx => fn(tx, facts)); }
  catch (error) {
    try {
      await audit.independent({ event: facts.event, entityId: facts.entityId || null,
        result: [401, 403, 404].includes(error.status) ? 'NEGADO' : 'FALHA', reason: error.code });
      context.failed.add(error);
    } catch {
      const unavailable = new ApiError(503, 'AUDITORIA_INDISPONIVEL', 'Auditoria indisponivel; tente novamente');
      context.failed.add(unavailable);
      throw unavailable;
    }
    throw error;
  }
}
const run = fn => (context.get().operationId ? fn() : context.run({}, fn));

async function attempts(userId, reservaId, tx) {
  const [rows] = await tx.execute(
    'SELECT idempotency_key, result, criado_em FROM tb_idempotencia_profissional WHERE actor_id=? AND operation=? ORDER BY id DESC LIMIT 20',
    [userId, operation(reservaId)]);
  return rows.map(row => ({ key: row.idempotency_key, ...parse(row.result) }));
}
async function saveAttempt(userId, reservaId, key, result, tx) {
  await tx.execute(
    `INSERT INTO tb_idempotencia_profissional (actor_id,operation,idempotency_key,request_fingerprint,result) VALUES (?,?,?,?,?)
     ON DUPLICATE KEY UPDATE result=VALUES(result)`,
    [userId, operation(reservaId), key, fingerprint(reservaId), JSON.stringify(result)]);
}
async function setPaymentStatus(pagamento, code, observacao, user, tx, extra = {}) {
  const status = await reservations.paymentStatusId(code, tx);
  await tx.execute(
    `UPDATE tb_pagamento SET id_status_pagamento=?, transacao_externa_id=COALESCE(?,transacao_externa_id),
       metodo=COALESCE(?,metodo), data_pagamento=COALESCE(?,data_pagamento) WHERE id_pagamento=?`,
    [status, extra.transacao ?? null, extra.metodo ?? null, extra.data ?? null, pagamento.id_pagamento]);
  await tx.execute('INSERT INTO tb_pagamento_status (id_pagamento,id_status_pagamento,id_usuario,observacao) VALUES (?,?,?,?)',
    [pagamento.id_pagamento, status, user?.id_usuario ?? null, observacao]);
  const changes = { id_status_pagamento: { before: String(pagamento.id_status_pagamento), after: String(status) } };
  if (extra.metodo) changes.metodo = { after: extra.metodo };
  await audit.record({ event: 'PAGAMENTO_STATUS_ATUALIZADO', entityId: String(pagamento.id_pagamento), safeChanges: changes }, tx);
}

function ownReservation(user, r) {
  if (!r) fail(404, 'NAO_ENCONTRADO', 'Reserva nao encontrada');
  if (!same(r.id_usuario, user.id_usuario)) fail(403, 'ACESSO_NEGADO', 'Somente o titular pode pagar a reserva');
}

// Fase 1, em transação com a reserva bloqueada: decide entre reaproveitar a tentativa
// pendente, recusar clique concorrente ou abrir um pagamento local PENDENTE novo.
async function prepare(user, reservaId, key) {
  return write(user, { event: 'PAGAMENTO_CHECKOUT_INICIADO' }, async (tx, facts) => {
    const r = await reservations.find(reservaId, tx, true);
    ownReservation(user, r);
    if (r.status_codigo !== 'PENDENTE') fail(409, 'RESERVA_NAO_PENDENTE', 'A reserva nao esta aguardando pagamento');
    if (!(cents(r.valor_total) > 0)) fail(409, 'RESERVA_SEM_COTACAO', 'Escolha um quarto antes de pagar esta reserva');
    if (r.checkin <= new Date().toISOString().slice(0, 10)) fail(409, 'RESERVA_VENCIDA', 'A data de check-in ja passou');
    const history = await attempts(user.id_usuario, reservaId, tx);
    const byKey = history.find(item => item.key === key);
    const latest = await reservations.latestPayment(reservaId, tx, true);
    if (latest?.status_codigo === 'APROVADO') fail(409, 'PAGAMENTO_JA_APROVADO', 'Esta reserva ja foi paga');
    if (byKey && !(latest?.status_codigo === 'PENDENTE' && same(byKey.id_pagamento, latest.id_pagamento)))
      fail(409, 'IDEMPOTENCIA_REUTILIZADA', 'Chave de pagamento ja utilizada; gere uma nova tentativa');
    if (latest?.status_codigo === 'PENDENTE') {
      const attempt = history.find(item => same(item.id_pagamento, latest.id_pagamento));
      if (attempt?.estado === 'PRONTO') return { ready: attempt, reserva: r };
      const age = Date.now() - Date.parse(attempt?.iniciado_em || 0);
      if (attempt?.estado === 'INICIANDO' && age < IN_PROGRESS_MS)
        fail(409, 'CHECKOUT_EM_ANDAMENTO', 'O pagamento ja esta sendo preparado; aguarde alguns segundos');
      // Tentativa sem retorno do provedor (ou lançamento preliminar): não pode mais ser paga.
      await setPaymentStatus(latest, 'EXPIRADO', 'Tentativa de checkout sem retorno do provedor', user, tx);
    }
    const status = await reservations.paymentStatusId('PENDENTE', tx);
    const [result] = await tx.execute(
      "INSERT INTO tb_pagamento (id_reserva,id_status_pagamento,provedor,valor) VALUES (?,?, 'MERCADO_PAGO', ?)",
      [reservaId, status, r.valor_total]);
    const pagamentoId = String(result.insertId);
    facts.entityId = pagamentoId;
    await tx.execute('INSERT INTO tb_pagamento_status (id_pagamento,id_status_pagamento,id_usuario,observacao) VALUES (?,?,?,?)',
      [pagamentoId, status, user.id_usuario, 'Checkout Mercado Pago iniciado (modo de teste)']);
    await saveAttempt(user.id_usuario, reservaId, key, { estado: 'INICIANDO', id_pagamento: pagamentoId, iniciado_em: new Date().toISOString() }, tx);
    await audit.record({ event: 'PAGAMENTO_CHECKOUT_INICIADO', entityId: pagamentoId, safeChanges: {
      id_reserva: { after: String(reservaId) }, id_status_pagamento: { after: String(status) },
      valor: { after: r.valor_total }, provedor: { after: 'MERCADO_PAGO' } } }, tx);
    return { pagamentoId, reserva: r, items: await reservations.items(reservaId, tx) };
  });
}

function preferenceFor(reserva, items, pagamentoId) {
  const back = `${env.APP_PUBLIC_URL.replace(/\/$/, '')}/api/v1/pagamentos/retorno?reserva=${reserva.id_reserva}`;
  const item = items[0];
  const title = item ? `Reserva #${reserva.id_reserva} - ${item.hotel_nome} - ${item.quarto_nome}` : `Reserva #${reserva.id_reserva}`;
  return {
    items: [{ id: `reserva-${reserva.id_reserva}`, title: title.slice(0, 250), quantity: 1,
      currency_id: 'BRL', unit_price: cents(reserva.valor_total) / 100 }],
    external_reference: reference(pagamentoId),
    back_urls: { success: back, pending: back, failure: back },
    auto_return: 'approved',
    statement_descriptor: 'HOSPEDJA'
  };
}

async function startCheckout(user, reservaId, key) {
  if (!env.PAYMENTS_ENABLED) fail(503, 'PAGAMENTOS_DESATIVADOS', 'Pagamentos indisponiveis no momento');
  return run(async () => {
    const prepared = await prepare(user, reservaId, key);
    if (prepared.ready) return { id_reserva: String(reservaId), id_pagamento: String(prepared.ready.id_pagamento), checkout_url: prepared.ready.url };
    const { pagamentoId } = prepared;
    let preference;
    try {
      // Chamada de rede fora da transação: nenhum bloqueio fica preso esperando o provedor.
      preference = await mercadopago.createPreference(preferenceFor(prepared.reserva, prepared.items, pagamentoId), `hj-pref-${pagamentoId}`);
    } catch (error) {
      await transaction.run(async tx => {
        const current = await reservations.latestPayment(reservaId, tx, true);
        if (current && same(current.id_pagamento, pagamentoId) && current.status_codigo === 'PENDENTE')
          await setPaymentStatus(current, 'EXPIRADO', 'Falha ao criar o checkout no Mercado Pago', user, tx);
        await saveAttempt(user.id_usuario, reservaId, key, { estado: 'FALHOU', id_pagamento: pagamentoId }, tx);
      }).catch(() => logger.error('checkout_failure_not_recorded', { id_pagamento: pagamentoId }));
      throw error;
    }
    await transaction.run(async tx => {
      await reservations.find(reservaId, tx, true);
      const current = await reservations.latestPayment(reservaId, tx, true);
      if (!current || !same(current.id_pagamento, pagamentoId) || current.status_codigo !== 'PENDENTE')
        fail(409, 'CHECKOUT_DESCARTADO', 'A tentativa de pagamento mudou; tente novamente');
      await saveAttempt(user.id_usuario, reservaId, key,
        { estado: 'PRONTO', id_pagamento: pagamentoId, preferencia: preference.id, url: preference.url }, tx);
    });
    return { id_reserva: String(reservaId), id_pagamento: pagamentoId, checkout_url: preference.url };
  });
}

const METHODS = { credit_card: 'CARTAO_CREDITO', debit_card: 'CARTAO_DEBITO', prepaid_card: 'CARTAO_DEBITO', ticket: 'BOLETO', bank_transfer: 'PIX' };
const PENDING = ['pending', 'in_process', 'authorized'];
const REFUSED = ['rejected', 'cancelled'];
function utc(value) {
  const time = Date.parse(value || '');
  return new Date(Number.isNaN(time) ? Date.now() : time).toISOString().slice(0, 19).replace('T', ' ');
}
// Só pagamentos que conferem referência, valor, moeda, ambiente e recebedor contam.
function evaluate(payments, pagamento) {
  const expected = cents(pagamento.valor);
  const valid = payments.filter(p => {
    const checks = {
      id: Boolean(p.id), referencia: p.external_reference === reference(pagamento.id_pagamento), moeda: p.currency_id === 'BRL',
      valor: typeof p.transaction_amount === 'number' && cents(p.transaction_amount) === expected,
      ambiente: p.live_mode === env.MP_EXPECTED_LIVE_MODE,
      recebedor: !env.MP_EXPECTED_COLLECTOR_ID || p.collector_id === env.MP_EXPECTED_COLLECTOR_ID
    };
    // Registra só os NOMES das conferências que falharam: nenhum valor do provedor vai para o log.
    const failed = Object.keys(checks).filter(key => !checks[key]);
    if (failed.length) logger.warn('mercadopago_payment_divergent', { id_pagamento: String(pagamento.id_pagamento), divergencias: failed.join(',') });
    return failed.length === 0;
  });
  const approved = valid.find(p => p.status === 'approved');
  if (approved) return { code: 'APROVADO', payment: approved };
  if (valid.some(p => PENDING.includes(p.status))) return null;
  const refused = valid.find(p => REFUSED.includes(p.status));
  return refused ? { code: 'RECUSADO', payment: refused } : null;
}

async function apply(user, reservaId, pagamentoId, decision) {
  return write(user, { event: 'PAGAMENTO_STATUS_ATUALIZADO', entityId: pagamentoId }, async tx => {
    const r = await reservations.find(reservaId, tx, true);
    const current = await reservations.latestPayment(reservaId, tx, true);
    // Outra consulta concorrente já aplicou a transição: nada a fazer.
    if (!current || !same(current.id_pagamento, pagamentoId) || current.status_codigo !== 'PENDENTE') return false;
    const p = decision.payment;
    const extra = { transacao: p.id, metodo: METHODS[p.payment_type_id] || null, data: decision.code === 'APROVADO' ? utc(p.date_approved) : null };
    try {
      await setPaymentStatus(current, decision.code,
        decision.code === 'APROVADO' ? 'Pagamento aprovado e conferido no Mercado Pago' : 'Pagamento recusado no Mercado Pago', null, tx, extra);
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') fail(409, 'PAGAMENTO_DUPLICADO', 'Transacao do provedor ja vinculada a outro pagamento');
      throw error;
    }
    if (decision.code === 'APROVADO' && r.status_codigo === 'PENDENTE') {
      const before = r.id_status_reserva;
      const confirmed = await reservations.statusId('CONFIRMADA', tx);
      await tx.execute('UPDATE tb_reserva SET id_status_reserva=? WHERE id_reserva=?', [confirmed, reservaId]);
      await tx.execute('INSERT INTO tb_reserva_status (id_reserva,id_status_reserva,id_usuario,observacao) VALUES (?,?,?,?)',
        [reservaId, confirmed, null, 'Reserva confirmada apos pagamento aprovado']);
      await audit.record({ event: 'RESERVA_CONFIRMADA', entityId: String(reservaId),
        safeChanges: { id_status_reserva: { before: String(before), after: String(confirmed) } } }, tx);
    }
    return true;
  });
}

function dto(r, pagamento, consulta) {
  return {
    id_reserva: String(r.id_reserva), status_reserva: r.status_codigo, valor_total: r.valor_total,
    pagamentos_habilitados: env.PAYMENTS_ENABLED, consulta,
    pagamento: pagamento ? { id_pagamento: String(pagamento.id_pagamento), status: pagamento.status_codigo, valor: pagamento.valor,
      metodo: pagamento.metodo, data_pagamento: pagamento.data_pagamento, criado_em: pagamento.criado_em } : null
  };
}

// Consulta ativa: lê o estado no Mercado Pago com o Access Token e aplica a transição conferida.
async function paymentStatus(user, reservaId) {
  return run(async () => {
    const read = async () => {
      const r = await reservations.find(reservaId);
      if (!r) fail(404, 'NAO_ENCONTRADO', 'Reserva nao encontrada');
      if (user.tipo_usuario !== 'ADMIN' && !same(r.id_usuario, user.id_usuario)) fail(403, 'ACESSO_NEGADO', 'Reserva de outro usuario');
      return { r, p: await reservations.latestPayment(reservaId) };
    };
    let { r, p } = await read();
    if (!p || p.status_codigo !== 'PENDENTE' || !env.PAYMENTS_ENABLED) return dto(r, p, 'LOCAL');
    let payments;
    try { payments = await mercadopago.searchPayments(reference(p.id_pagamento)); }
    catch (error) {
      if (!(error instanceof ApiError)) throw error;
      return dto(r, p, 'INDISPONIVEL');
    }
    const decision = evaluate(payments, p);
    if (!decision) return dto(r, p, 'ATUALIZADA');
    await apply(user, reservaId, String(p.id_pagamento), decision);
    ({ r, p } = await read());
    return dto(r, p, 'ATUALIZADA');
  });
}

// O recorte só usa contas de teste: com live_mode=true o recebedor obrigatório é a conta vendedora de teste.
function config() { return { habilitado: env.PAYMENTS_ENABLED, provedor: 'MERCADO_PAGO', modo_teste: true }; }

module.exports = { startCheckout, paymentStatus, config, evaluate, preferenceFor, cents, reference };
