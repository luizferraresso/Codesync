'use strict';
// Checkout Pro do Mercado Pago (modo de teste), sem webhook: a confirmação é feita
// por consulta ativa ao provedor. Parâmetros da URL de retorno nunca confirmam nada.
const crypto = require('crypto');
const env = require('../config/env');
const context = require('../audit/context');
const transaction = require('../audit/transaction');
const audit = require('./domain-audit.service');
const reservations = require('../repositories/reservation.repository');
const tours = require('../repositories/tour.repository');
const availability = require('./availability.service');
const mercadopago = require('../integrations/mercadopago.client');
const { ApiError, fail } = require('../utils/errors');
const logger = require('../utils/logger');

const REF_PREFIX = 'hj-pag-';
const IN_PROGRESS_MS = 60000;
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
// Validade da preferência no Mercado Pago: depois disso o link não aceita novos pagamentos.
const CHECKOUT_TTL_MS = 30 * MINUTE;
// Folga para um pagamento iniciado perto do vencimento aparecer na busca antes de expirar a tentativa.
const GRACE_MS = 5 * MINUTE;
// Tentativas RECUSADO/EXPIRADO continuam conferidas por este prazo após o vencimento (aprovação tardia).
const LATE_WINDOW_MS = DAY;
// Preferências criadas antes da validade (sem expira_em) não expiram no Mercado Pago.
const LEGACY_LOCAL_MS = DAY, LEGACY_LATE_MS = 30 * DAY;
const MAX_PREVIOUS = 5;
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
// DATETIME do MySQL chega como texto UTC ('YYYY-MM-DD HH:MM:SS'); ISO com fuso também é aceito.
function timeOf(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== 'string' || !value) return NaN;
  const text = value.includes('T') ? value : value.replace(' ', 'T');
  return Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(text) ? text : `${text}Z`);
}
// Formato aceito pelo Mercado Pago nas datas de validade (milissegundos e fuso explícito).
const mpDate = time => new Date(time).toISOString().replace('Z', '+00:00');
// Prazos de uma tentativa entregue ao cliente: end = vencimento do link; local = quando a tentativa
// sem pagamento passa a EXPIRADO; late = até quando uma aprovação tardia ainda é procurada.
function deadline(attempt, payment) {
  const end = timeOf(attempt?.expira_em);
  if (!Number.isNaN(end)) return { end, local: end + GRACE_MS, late: end + LATE_WINDOW_MS };
  const created = timeOf(payment?.criado_em);
  if (Number.isNaN(created)) return null;
  return { end: created + LEGACY_LOCAL_MS, local: created + LEGACY_LOCAL_MS, late: created + LEGACY_LATE_MS };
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

async function assertStillFree(r, booked, rooms, tx) {
  for (const [index, item] of booked.entries()) {
    const room = rooms[index];
    if (!room) continue;
    const busy = await availability.occupied([item.id_tipo_quarto], r.checkin, r.checkout, { exclude: r.id_reserva, tx, lock: true });
    if (availability.free(room, busy.get(String(item.id_tipo_quarto))) < Number(item.quantidade))
      fail(409, 'QUARTO_SEM_VAGA', 'O quarto desta reserva nao esta mais livre nessas datas; faca uma nova reserva');
  }
}

// Fase 1, em transação com a reserva bloqueada: decide entre reaproveitar a tentativa
// pendente, recusar clique concorrente ou abrir um pagamento local PENDENTE novo.
async function prepare(user, reservaId, key) {
  return write(user, { event: 'PAGAMENTO_CHECKOUT_INICIADO' }, async (tx, facts) => {
    await require('./restriction.service').guard(tx);
    // Reserva de quarto: bloqueia o tipo de quarto antes da reserva (mesma ordem da criação).
    const booked = (await reservations.items(reservaId, tx)) || [];
    const rooms = [];
    for (const item of booked) rooms.push(await reservations.roomForBooking(item.id_tipo_quarto, tx, true));
    const r = await reservations.find(reservaId, tx, true);
    ownReservation(user, r);
    if (!await require('./restriction.service').reservationAllowed(r,tx)) fail(409,'RESTRICAO_VIGENTE','Novas contratacoes estao indisponiveis para este alvo');
    const [refunds]=await tx.execute("SELECT 1 FROM tb_estorno WHERE id_reserva=? AND decisao<>'RECUSADA' LIMIT 1",[reservaId]);
    if (refunds.length) fail(409,'ESTORNO_EM_ANDAMENTO','A reserva possui um pedido de estorno');
    if (r.status_codigo !== 'PENDENTE') fail(409, 'RESERVA_NAO_PENDENTE', 'A reserva nao esta aguardando pagamento');
    if (!(cents(r.valor_total) > 0)) fail(409, 'RESERVA_SEM_COTACAO', 'Escolha um quarto antes de pagar esta reserva');
    if (r.checkin <= new Date().toISOString().slice(0, 10)) fail(409, 'RESERVA_VENCIDA', 'A data de check-in ja passou');
    // Passeio com guia: só pode ser pago depois que o guia aceitar.
    const tour = await tours.forReservation(reservaId, tx);
    if (tour && tour.status !== 'CONFIRMADA') fail(409, 'AGUARDANDO_ACEITE_GUIA', 'O guia ainda nao aceitou este passeio');
    const history = await attempts(user.id_usuario, reservaId, tx);
    const byKey = history.find(item => item.key === key);
    const latest = await reservations.latestPayment(reservaId, tx, true);
    if (latest?.status_codigo === 'APROVADO') fail(409, 'PAGAMENTO_JA_APROVADO', 'Esta reserva ja foi paga');
    if (byKey && !(latest?.status_codigo === 'PENDENTE' && same(byKey.id_pagamento, latest.id_pagamento)))
      fail(409, 'IDEMPOTENCIA_REUTILIZADA', 'Chave de pagamento ja utilizada; gere uma nova tentativa');
    if (latest?.status_codigo === 'PENDENTE') {
      const attempt = history.find(item => same(item.id_pagamento, latest.id_pagamento));
      if (attempt?.estado === 'PRONTO') {
        const limits = deadline(attempt, latest);
        if (!limits || Date.now() < limits.end) return { ready: attempt, reserva: r };
        // Link vencido, mas a consulta ainda não pôde encerrar a tentativa (Pix/boleto em
        // processamento, provedor sem resposta ou folga do vencimento): não abre outra cobrança.
        fail(409, 'PAGAMENTO_EM_VERIFICACAO', 'O link anterior do Mercado Pago venceu e ainda esta em conferencia; consulte o pagamento e tente novamente em alguns minutos');
      }
      const age = Date.now() - Date.parse(attempt?.iniciado_em || 0);
      if (attempt?.estado === 'INICIANDO' && age < IN_PROGRESS_MS)
        fail(409, 'CHECKOUT_EM_ANDAMENTO', 'O pagamento ja esta sendo preparado; aguarde alguns segundos');
      // Tentativa sem retorno do provedor (ou lançamento preliminar): não pode mais ser paga.
      await setPaymentStatus(latest, 'EXPIRADO', 'Tentativa de checkout sem retorno do provedor', user, tx);
    }
    // A reserva pendente segura o quarto por 1 hora; depois disso, o quarto pode ter ido para outro cliente.
    await assertStillFree(r, booked, rooms, tx);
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
    return { pagamentoId, reserva: r, items: await reservations.items(reservaId, tx), tour };
  });
}

// A preferência vence em CHECKOUT_TTL_MS: um link antigo (recusado, abandonado ou substituído)
// não aceita novos pagamentos, o que evita cobrança dupla por tentativas paralelas.
function preferenceFor(reserva, items, pagamentoId, expiresAt = Date.now() + CHECKOUT_TTL_MS, tour = null) {
  const back = `${env.APP_PUBLIC_URL.replace(/\/$/, '')}/api/v1/pagamentos/retorno?reserva=${reserva.id_reserva}`;
  const item = items[0];
  const title = tour ? `Passeio #${reserva.id_reserva} - Guia ${tour.guia_nome} - ${tour.data_servico}`
    : item ? `Reserva #${reserva.id_reserva} - ${item.hotel_nome} - ${item.quarto_nome}` : `Reserva #${reserva.id_reserva}`;
  return {
    items: [{ id: `reserva-${reserva.id_reserva}`, title: title.slice(0, 250), quantity: 1,
      currency_id: 'BRL', unit_price: cents(reserva.valor_total) / 100 }],
    external_reference: reference(pagamentoId),
    back_urls: { success: back, pending: back, failure: back },
    auto_return: 'approved',
    statement_descriptor: 'HOSPEDJA',
    expires: true,
    // Começa um pouco antes para tolerar diferença de relógio com o Mercado Pago.
    expiration_date_from: mpDate(expiresAt - CHECKOUT_TTL_MS - 5 * MINUTE),
    expiration_date_to: mpDate(expiresAt)
  };
}

const METHODS = { credit_card: 'CARTAO_CREDITO', debit_card: 'CARTAO_DEBITO', prepaid_card: 'CARTAO_DEBITO', ticket: 'BOLETO', bank_transfer: 'PIX' };
const PENDING = ['pending', 'in_process', 'authorized'];
const REFUSED = ['rejected', 'cancelled'];
function utc(value) {
  const time = Date.parse(value || '');
  return new Date(Number.isNaN(time) ? Date.now() : time).toISOString().slice(0, 19).replace('T', ' ');
}
// Só pagamentos que conferem referência, valor, moeda, ambiente e recebedor contam.
function validPayments(payments, pagamento) {
  const expected = cents(pagamento.valor);
  return payments.filter(p => {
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
}
function decide(valid) {
  const approved = valid.find(p => p.status === 'approved');
  if (approved) return { code: 'APROVADO', payment: approved };
  if (valid.some(p => PENDING.includes(p.status))) return null;
  const refused = valid.find(p => REFUSED.includes(p.status));
  return refused ? { code: 'RECUSADO', payment: refused } : null;
}
const evaluate = (payments, pagamento) => decide(validPayments(payments, pagamento));

const NOTES = {
  APROVADO: 'Pagamento aprovado e conferido no Mercado Pago',
  APROVADO_TARDIO: 'Pagamento aprovado em tentativa anterior e conferido no Mercado Pago',
  RECUSADO: 'Pagamento recusado no Mercado Pago',
  EXPIRADO: 'Link do Mercado Pago vencido sem pagamento'
};
// late=false: só a tentativa mais recente e PENDENTE muda. late=true: aprovação encontrada numa
// tentativa anterior (RECUSADO/EXPIRADO), possível porque o comprador pode pagar de novo na mesma preferência.
async function apply(user, reservaId, pagamentoId, decision, late = false) {
  return write(user, { event: 'PAGAMENTO_STATUS_ATUALIZADO', entityId: pagamentoId }, async tx => {
    await require('./restriction.service').guard(tx);
    const booked=(await reservations.items(reservaId,tx))||[];
    const rooms=[];
    for (const item of booked) rooms.push(await reservations.roomForBooking(item.id_tipo_quarto,tx,true));
    const r = await reservations.find(reservaId, tx, true);
    const latest = await reservations.latestPayment(reservaId, tx, true);
    const target = late ? await reservations.paymentById(pagamentoId, reservaId, tx, true) : latest;
    // Outra consulta concorrente já aplicou a transição: nada a fazer.
    if (!r || !target || !same(target.id_pagamento, pagamentoId)) return false;
    if (late ? decision.code !== 'APROVADO' || r.status_codigo !== 'PENDENTE' || !['RECUSADO', 'EXPIRADO'].includes(target.status_codigo)
      : target.status_codigo !== 'PENDENTE') return false;
    const p = decision.payment;
    const extra = p ? { transacao: p.id, metodo: METHODS[p.payment_type_id] || null, data: decision.code === 'APROVADO' ? utc(p.date_approved) : null } : {};
    try {
      await setPaymentStatus(target, decision.code, NOTES[late ? 'APROVADO_TARDIO' : decision.code], null, tx, extra);
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') fail(409, 'PAGAMENTO_DUPLICADO', 'Transacao do provedor ja vinculada a outro pagamento');
      throw error;
    }
    if (decision.code !== 'APROVADO') return true;
    if (latest && !same(latest.id_pagamento,target.id_pagamento) && latest.status_codigo==='PENDENTE')
      await setPaymentStatus(latest,'EXPIRADO','Outra tentativa desta reserva foi aprovada no Mercado Pago',null,tx);
    let canConfirm=await require('./restriction.service').reservationAllowed(r,tx);
    try { await assertStillFree(r,booked,rooms,tx); } catch(error) { if (error.code!=='QUARTO_SEM_VAGA') throw error; canConfirm=false; }
    if (!canConfirm) {
      // Dinheiro recebido é registrado; serviço proibido/sem vaga não é confirmado.
      await tx.execute('UPDATE tb_reserva SET requer_revisao=1 WHERE id_reserva=?',[reservaId]);
      await audit.record({event:'RESERVA_ALTERADA',entityId:String(reservaId),safeChanges:{requer_revisao:{before:Number(r.requer_revisao||0),after:1}}},tx);
      return true;
    }
    // A tentativa mais nova deixa de valer: a reserva já está paga por outra.
    if (r.status_codigo === 'PENDENTE') {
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

// Tentativa PENDENTE que não vai mais receber pagamento: link vencido (com folga), preparo
// interrompido ou lançamento preliminar sem checkout (o cliente nunca recebeu link).
function abandoned(attempt, payment, now) {
  if (attempt?.estado === 'PRONTO') {
    const limits = deadline(attempt, payment);
    return Boolean(limits) && now > limits.local;
  }
  if (attempt?.estado === 'INICIANDO') return !(now - Date.parse(attempt.iniciado_em || '') < IN_PROGRESS_MS);
  return true;
}
const search = async pagamento => mercadopago.searchPayments(reference(pagamento.id_pagamento));
const providerDown = error => { if (!(error instanceof ApiError)) throw error; };

// Consulta ativa: confere a tentativa atual, procura aprovação tardia em tentativas anteriores
// ainda dentro do prazo e encerra tentativas abandonadas. Não lança se o provedor estiver fora.
async function sync(user, r, p) {
  const outcome = { searched: false, unavailable: false, previousUnknown: false, changed: false };
  if (!env.PAYMENTS_ENABLED || !r || !p) return outcome;
  const checkLatest = p.status_codigo === 'PENDENTE', checkPrevious = r.status_codigo === 'PENDENTE';
  if (!checkLatest && !checkPrevious) return outcome;
  const { payments, history } = await transaction.run(async tx => ({
    payments: (await reservations.recentPayments(r.id_reserva, tx)) || [],
    history: await attempts(r.id_usuario, r.id_reserva, tx)
  }));
  const attemptOf = id => history.find(item => same(item.id_pagamento, id));
  const now = Date.now();
  if (checkPrevious) {
    const previous = payments.filter(item => {
      if (!['RECUSADO', 'EXPIRADO'].includes(item.status_codigo)) return false;
      const attempt = attemptOf(item.id_pagamento);
      const limits = attempt?.estado === 'PRONTO' ? deadline(attempt, item) : null;
      return Boolean(limits) && now <= limits.late;
    }).slice(0, MAX_PREVIOUS);
    for (const item of previous) {
      let found;
      outcome.searched = true;
      try { found = await search(item); } catch (error) { providerDown(error); outcome.unavailable = outcome.previousUnknown = true; continue; }
      const decision = decide(validPayments(found, item));
      if (decision?.code === 'APROVADO') {
        outcome.changed = await apply(user, r.id_reserva, String(item.id_pagamento), decision, true);
        if (outcome.changed) return outcome;
      }
    }
  }
  if (!checkLatest) return outcome;
  let found;
  outcome.searched = true;
  try { found = await search(p); } catch (error) { providerDown(error); outcome.unavailable = true; return outcome; }
  const valid = validPayments(found, p);
  const decision = decide(valid);
  if (decision) outcome.changed = await apply(user, r.id_reserva, String(p.id_pagamento), decision);
  else if (!valid.some(item => PENDING.includes(item.status)) && abandoned(attemptOf(p.id_pagamento), p, now))
    outcome.changed = await apply(user, r.id_reserva, String(p.id_pagamento), { code: 'EXPIRADO' });
  return outcome;
}

async function startCheckout(user, reservaId, key) {
  if (!env.PAYMENTS_ENABLED) fail(503, 'PAGAMENTOS_DESATIVADOS', 'Pagamentos indisponiveis no momento');
  return run(async () => {
    // Antes de abrir outra tentativa, confere no Mercado Pago as anteriores: um pagamento feito
    // de novo num link recusado confirma a reserva em vez de gerar uma segunda cobrança.
    const current = await reservations.find(reservaId);
    if (current && same(current.id_usuario, user.id_usuario)) {
      const outcome = await sync(user, current, await reservations.latestPayment(reservaId));
      if (outcome.previousUnknown)
        fail(503, 'PROVEDOR_INDISPONIVEL', 'Nao foi possivel conferir as tentativas anteriores no Mercado Pago; tente novamente em instantes');
    }
    const prepared = await prepare(user, reservaId, key);
    if (prepared.ready) return { id_reserva: String(reservaId), id_pagamento: String(prepared.ready.id_pagamento), checkout_url: prepared.ready.url };
    const { pagamentoId } = prepared;
    const expiresAt = Date.now() + CHECKOUT_TTL_MS;
    let preference;
    try {
      // Chamada de rede fora da transação: nenhum bloqueio fica preso esperando o provedor.
      preference = await mercadopago.createPreference(preferenceFor(prepared.reserva, prepared.items, pagamentoId, expiresAt, prepared.tour), `hj-pref-${pagamentoId}`);
    } catch (error) {
      await transaction.run(async tx => {
        const latest = await reservations.latestPayment(reservaId, tx, true);
        if (latest && same(latest.id_pagamento, pagamentoId) && latest.status_codigo === 'PENDENTE')
          await setPaymentStatus(latest, 'EXPIRADO', 'Falha ao criar o checkout no Mercado Pago', user, tx);
        await saveAttempt(user.id_usuario, reservaId, key, { estado: 'FALHOU', id_pagamento: pagamentoId }, tx);
      }).catch(() => logger.error('checkout_failure_not_recorded', { id_pagamento: pagamentoId }));
      throw error;
    }
    await transaction.run(async tx => {
      await reservations.find(reservaId, tx, true);
      const latest = await reservations.latestPayment(reservaId, tx, true);
      if (!latest || !same(latest.id_pagamento, pagamentoId) || latest.status_codigo !== 'PENDENTE')
        fail(409, 'CHECKOUT_DESCARTADO', 'A tentativa de pagamento mudou; tente novamente');
      await saveAttempt(user.id_usuario, reservaId, key, { estado: 'PRONTO', id_pagamento: pagamentoId, preferencia: preference.id,
        url: preference.url, expira_em: new Date(expiresAt).toISOString() }, tx);
    });
    return { id_reserva: String(reservaId), id_pagamento: pagamentoId, checkout_url: preference.url };
  });
}

function dto(r, pagamento, consulta) {
  return {
    id_reserva: String(r.id_reserva), status_reserva: r.status_codigo, valor_total: r.valor_total,
    pagamentos_habilitados: env.PAYMENTS_ENABLED, consulta,
    requer_revisao: Boolean(Number(r.requer_revisao)),
    pagamento: pagamento ? { id_pagamento: String(pagamento.id_pagamento), status: pagamento.status_codigo, valor: pagamento.valor,
      metodo: pagamento.metodo, data_pagamento: pagamento.data_pagamento, criado_em: pagamento.criado_em } : null
  };
}
async function read(user, reservaId) {
  const r = await reservations.find(reservaId);
  if (!r) fail(404, 'NAO_ENCONTRADO', 'Reserva nao encontrada');
  if (user.tipo_usuario !== 'ADMIN' && !same(r.id_usuario, user.id_usuario)) fail(403, 'ACESSO_NEGADO', 'Reserva de outro usuario');
  return { r, p: await reservations.settledPayment(reservaId) || await reservations.latestPayment(reservaId) };
}

// Consulta ativa: lê o estado no Mercado Pago com o Access Token e aplica a transição conferida.
async function paymentStatus(user, reservaId) {
  return run(async () => {
    let { r, p } = await read(user, reservaId);
    const outcome = await sync(user, r, p);
    if (outcome.changed) ({ r, p } = await read(user, reservaId));
    return dto(r, p, !outcome.searched ? 'LOCAL' : outcome.unavailable ? 'INDISPONIVEL' : 'ATUALIZADA');
  });
}

// Antes de cancelar: um pagamento aprovado (inclusive tardio) confirma a reserva e um link
// vencido sem pagamento expira, liberando o cancelamento. Sem resposta do provedor, não cancela.
// Reserva inexistente ou de outro usuário segue para o cancelamento, que responde 404/403 auditado.
async function settleBeforeCancel(user, reservaId) {
  if (!env.PAYMENTS_ENABLED) return;
  await run(async () => {
    const r = await reservations.find(reservaId);
    if (!r || (user.tipo_usuario !== 'ADMIN' && !same(r.id_usuario, user.id_usuario))) return;
    const outcome = await sync(user, r, await reservations.latestPayment(reservaId));
    if (outcome.unavailable)
      fail(503, 'PROVEDOR_INDISPONIVEL', 'Nao foi possivel conferir o pagamento no Mercado Pago; tente cancelar novamente em instantes');
  });
}

// O recorte só usa contas de teste: com live_mode=true o recebedor obrigatório é a conta vendedora de teste.
function config() { return { habilitado: env.PAYMENTS_ENABLED, provedor: 'MERCADO_PAGO', modo_teste: true }; }

module.exports = { startCheckout, paymentStatus, settleBeforeCancel, config, evaluate, preferenceFor, cents, reference, timeOf,
  CHECKOUT_TTL_MS, GRACE_MS };
