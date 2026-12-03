'use strict';
// Contratação de guia (passeio). Cada passeio é uma reserva própria, sem quarto, com checkout próprio:
// o cliente solicita -> o guia aceita (o dia fica ocupado) ou recusa -> o cliente paga pelo Mercado Pago.
// O valor é a diária do guia lida no servidor e congelada na solicitação.
const crypto = require('crypto');
const context = require('../audit/context');
const transaction = require('../audit/transaction');
const audit = require('./domain-audit.service');
const reservations = require('../repositories/reservation.repository');
const tours = require('../repositories/tour.repository');
const professional = require('../repositories/professional.repository');
const { cents } = require('./reservation.service');
const { ApiError, fail } = require('../utils/errors');

const MAX_DAYS_AHEAD = 180;
const MAX_PENDING = 5;
const OPERATION = 'PASSEIO_SOLICITACAO';
const DAY = 86400000;
const same = (a, b) => String(a) === String(b);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const money = value => (value / 100).toFixed(2);
const published = g => g.estado_publicacao === 'APROVADA' || (g.estado_publicacao === null && Boolean(Number(g.publicado_legado)));
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'Cliente';

// Mesmo padrão do checkout: sucesso auditado na transação; falha em transação independente (sem auditoria -> 503).
async function write(user, facts, fn) {
  const execute = async () => {
    context.setActor(user);
    try { return await transaction.run(async tx => { await require('./restriction.service').guard(tx); return fn(tx,facts); }); }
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
  };
  return context.get().operationId ? execute() : context.run({}, execute);
}

function eligible(guide) {
  return Boolean(guide) && guide.tipo_guia === 'INTERNO' && guide.id_usuario !== null && guide.status === 'ATIVO'
    && guide.status_aprovacao === 'APROVADO' && published(guide) && guide.valor_diaria !== null && cents(guide.valor_diaria) > 0;
}
function fingerprint(user, data) {
  const canonical = Object.keys(data).sort().map(key => [key, data[key] ?? null]);
  return crypto.createHash('sha256').update(`passeio:${user.id_usuario}:${JSON.stringify(canonical)}`).digest();
}
async function priorRequest(user, key, tx) {
  const [rows] = await tx.execute(
    'SELECT request_fingerprint, result FROM tb_idempotencia_profissional WHERE actor_id=? AND operation=? AND idempotency_key=?',
    [user.id_usuario, OPERATION, key]);
  if (!rows[0]) return null;
  const result = typeof rows[0].result === 'string' ? JSON.parse(rows[0].result) : rows[0].result;
  return { fingerprint: Buffer.from(rows[0].request_fingerprint), result };
}
async function history(reservaId, statusId, user, note, tx) {
  await tx.execute('INSERT INTO tb_reserva_status (id_reserva,id_status_reserva,id_usuario,observacao) VALUES (?,?,?,?)',
    [reservaId, statusId, user?.id_usuario ?? null, note]);
}

async function request(user, data, key) {
  const day = data.data_servico;
  if (day <= today()) fail(422, 'DATA_INVALIDA', 'O passeio precisa ser a partir de amanha');
  if (day > addDays(today(), MAX_DAYS_AHEAD)) fail(422, 'DATA_INVALIDA', `O passeio pode ser marcado com ate ${MAX_DAYS_AHEAD} dias de antecedencia`);
  const id = await write(user, { event: 'PASSEIO_SOLICITADO' }, async (tx, facts) => {
    // Ordem dos bloqueios: cliente -> guia (o aceite bloqueia guia -> reservas; nenhum fluxo faz o inverso).
    await tours.lockUser(user.id_usuario, tx);
    await require('./restriction.service').assertAllowed('CLIENTE',user.id_usuario,tx);
    await require('./restriction.service').assertAllowed('GUIA',data.id_guia,tx);
    const print = fingerprint(user, data);
    const prior = await priorRequest(user, key, tx);
    if (prior) {
      if (!crypto.timingSafeEqual(prior.fingerprint, print)) fail(409, 'IDEMPOTENCIA_CONFLITO', 'A chave ja foi usada com outros dados');
      facts.entityId = prior.result.id_reserva;
      return prior.result.id_reserva;
    }
    const guide = await tours.lockGuide(data.id_guia, tx);
    if (!eligible(guide) || !await professional.activeGuide(guide.id_usuario, tx))
      fail(404, 'GUIA_INDISPONIVEL', 'Guia nao encontrado ou indisponivel para contratacao');
    if (same(guide.id_usuario, user.id_usuario)) fail(422, 'CONTRATACAO_PROPRIA', 'Voce nao pode contratar o seu proprio passeio');
    if (await tours.dayTaken(guide.id_guia, day, tx)) fail(409, 'GUIA_OCUPADO', 'O guia ja tem um passeio confirmado nesta data; escolha outro dia');
    if (await tours.openRequestOf(user.id_usuario, guide.id_guia, day, tx))
      fail(409, 'SOLICITACAO_DUPLICADA', 'Voce ja tem uma solicitacao com este guia nesta data');
    if (await tours.pendingCount(user.id_usuario, today(), tx) >= MAX_PENDING)
      fail(409, 'LIMITE_SOLICITACOES', `Voce ja tem ${MAX_PENDING} solicitacoes aguardando resposta de guias`);
    const valor = money(cents(guide.valor_diaria));
    const status = await reservations.statusId('PENDENTE', tx);
    const code = `HJ-${crypto.randomUUID().replace(/-/g, '').slice(0, 24).toUpperCase()}`;
    const [result] = await tx.execute(
      `INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total,taxas,observacoes)
       VALUES (?,?,?,?,?,?,?,0,?)`,
      [user.id_usuario, status, code, day, addDays(day, 1), data.quantidade_pessoas, valor, data.observacoes ?? null]);
    const reservaId = String(result.insertId);
    facts.entityId = reservaId;
    await tours.insert({ id_reserva: reservaId, id_guia: guide.id_guia, data_servico: day,
      horario_inicio: data.horario_inicio, horario_fim: data.horario_fim, valor }, tx);
    await history(reservaId, status, user, 'Passeio solicitado; aguardando aceite do guia', tx);
    await require('./reservation-context.service').capture(reservaId,tx);
    await tx.execute(
      'INSERT INTO tb_idempotencia_profissional (actor_id,operation,idempotency_key,request_fingerprint,result) VALUES (?,?,?,?,?)',
      [user.id_usuario, OPERATION, key, print, JSON.stringify({ id_reserva: reservaId })]);
    const changes = { id_status_reserva: { after: String(status) }, checkin: { after: day }, checkout: { after: addDays(day, 1) },
      quantidade_hospedes: { after: data.quantidade_pessoas }, valor_total: { after: valor } };
    if (data.observacoes) changes.observacoes = { after: true };
    await audit.record({ event: 'PASSEIO_SOLICITADO', entityId: reservaId, subjectId: String(user.id_usuario), safeChanges: changes }, tx);
    return reservaId;
  });
  return require('./reservation.service').detail(user, id);
}

// Encerra uma contratação e a reserva do passeio (recusa, recusa automática ou liberação pelo guia).
async function close(booking, event, note, user, tx) {
  await tours.setStatus(booking.id_reserva_guia, 'CANCELADA', tx);
  const changes = {};
  if (booking.reserva_status === 'PENDENTE') {
    const cancelled = await reservations.statusId('CANCELADA', tx);
    await tx.execute('UPDATE tb_reserva SET id_status_reserva=? WHERE id_reserva=?', [cancelled, booking.id_reserva]);
    await history(booking.id_reserva, cancelled, user, note, tx);
    changes.id_status_reserva = { before: String(booking.id_status_reserva), after: String(cancelled) };
  }
  await audit.record({ event, entityId: String(booking.id_reserva), subjectId: String(booking.id_usuario), safeChanges: changes }, tx);
}

// Ações do guia sobre uma contratação dele. Contratação de outro guia responde 404.
function guideAction(event, fn) {
  return (user, id) => write(user, { event }, async (tx, facts) => {
    if (user.tipo_usuario !== 'GUIA') fail(403, 'ACESSO_NEGADO', 'Somente o guia contratado pode responder');
    const guide = await tours.guideOfUser(user.id_usuario, tx);
    const found = guide && await tours.booking(id, tx);
    if (!found || !same(found.id_guia, guide.id_guia)) fail(404, 'NAO_ENCONTRADO', 'Contratacao nao encontrada');
    facts.entityId = String(found.id_reserva);
    // Ordem dos bloqueios: guia -> reserva -> contratação.
    await tours.lockGuide(guide.id_guia, tx);
    const booking = await tours.booking(id, tx, true);
    await fn(booking, guide, tx, user);
    return guideView((await tours.forGuide(guide.id_guia, tx)).find(row => same(row.id_reserva_guia, id)));
  });
}

const accept = guideAction('PASSEIO_ACEITO', async (booking, guide, tx, user) => {
  await require('./restriction.service').assertAllowed('GUIA',guide.id_guia,tx);
  await require('./restriction.service').assertAllowed('CLIENTE',booking.id_usuario,tx);
  if (booking.status !== 'PENDENTE' || booking.reserva_status !== 'PENDENTE') fail(409, 'ESTADO_INVALIDO', 'Esta solicitacao nao esta aguardando resposta');
  if (booking.data_servico <= today()) fail(409, 'SOLICITACAO_VENCIDA', 'A data deste passeio ja passou');
  if (await tours.dayTaken(guide.id_guia, booking.data_servico, tx)) fail(409, 'GUIA_OCUPADO', 'Voce ja aceitou outro passeio nesta data');
  await tours.setStatus(booking.id_reserva_guia, 'CONFIRMADA', tx);
  await history(booking.id_reserva, booking.id_status_reserva, user, 'Guia aceitou o passeio; aguardando pagamento', tx);
  await audit.record({ event: 'PASSEIO_ACEITO', entityId: String(booking.id_reserva), subjectId: String(booking.id_usuario), safeChanges: {} }, tx);
  // O guia atende um cliente por dia: as outras solicitações do mesmo dia são recusadas automaticamente.
  for (const other of await tours.pendingSameDay(guide.id_guia, booking.data_servico, booking.id_reserva_guia, tx)) {
    const row = await tours.booking(other, tx, true);
    if (row?.status === 'PENDENTE' && row.reserva_status === 'PENDENTE')
      await close(row, 'PASSEIO_RECUSADO', 'Guia ja reservado nesta data', user, tx);
  }
});

const refuse = guideAction('PASSEIO_RECUSADO', async (booking, _guide, tx, user) => {
  if (booking.status !== 'PENDENTE' || booking.reserva_status !== 'PENDENTE') fail(409, 'ESTADO_INVALIDO', 'Esta solicitacao nao esta aguardando resposta');
  await close(booking, 'PASSEIO_RECUSADO', 'Passeio recusado pelo guia', user, tx);
});

// Desistência depois do aceite: só sem nenhuma tentativa de pagamento, para que um link
// já entregue ao cliente nunca confirme um passeio que o guia liberou.
const release = guideAction('PASSEIO_LIBERADO_PELO_GUIA', async (booking, _guide, tx, user) => {
  if (booking.status !== 'CONFIRMADA' || booking.reserva_status === 'CANCELADA') fail(409, 'ESTADO_INVALIDO', 'Somente passeios aceitos podem ser liberados');
  if (booking.reserva_status !== 'PENDENTE') fail(409, 'PASSEIO_PAGO', 'Passeio ja pago nao pode ser liberado (sem estorno nesta versao)');
  if (await reservations.anyPayment(booking.id_reserva, tx))
    fail(409, 'PAGAMENTO_INICIADO', 'O cliente ja iniciou o pagamento; a data nao pode mais ser liberada por aqui');
  await close(booking, 'PASSEIO_LIBERADO_PELO_GUIA', 'Guia liberou a data antes do pagamento', user, tx);
});

// Situação única para as telas, derivada da contratação e da reserva.
function situation(status, reservaStatus, date) {
  if (status === 'CANCELADA' || reservaStatus === 'CANCELADA') return 'CANCELADA';
  if (reservaStatus === 'CONFIRMADA') return 'PAGA';
  if (date <= today()) return 'VENCIDA';
  return status === 'CONFIRMADA' ? 'AGUARDANDO_PAGAMENTO' : 'AGUARDANDO_ACEITE';
}
function guideView(row) {
  if (!row) return null;
  const paid = row.reserva_status === 'CONFIRMADA' && row.status === 'CONFIRMADA';
  return {
    id_contratacao: String(row.id_reserva_guia), id_reserva: String(row.id_reserva), data_servico: row.data_servico,
    horario_inicio: row.horario_inicio, horario_fim: row.horario_fim, valor: row.valor, pessoas: Number(row.quantidade_hospedes),
    observacoes: row.observacoes, solicitado_em: row.data_reserva, situacao: situation(row.status, row.reserva_status, row.data_servico),
    // Contatos do cliente só depois do pagamento confirmado; antes, apenas o primeiro nome.
    cliente: paid ? { nome: row.cliente_nome, email: row.cliente_email, telefone: row.cliente_telefone } : { nome: firstName(row.cliente_nome) }
  };
}
async function listForGuide(user) {
  if (user.tipo_usuario !== 'GUIA') fail(403, 'ACESSO_NEGADO', 'Somente guias tem contratacoes');
  const guide = await tours.guideOfUser(user.id_usuario);
  if (!guide) return [];
  return (await tours.forGuide(guide.id_guia)).map(guideView);
}

// Visão do cliente (usada em GET /reservas): contatos do guia só depois do pagamento.
function clientView(row, reservaStatus) {
  return {
    id_contratacao: String(row.id_reserva_guia), id_guia: String(row.id_guia), guia_nome: row.guia_nome, data_servico: row.data_servico,
    horario_inicio: row.horario_inicio, horario_fim: row.horario_fim, valor: row.valor, status: row.status,
    situacao: situation(row.status, reservaStatus, row.data_servico),
    contato_guia: reservaStatus === 'CONFIRMADA' && row.status === 'CONFIRMADA' ? { email: row.guia_email, telefone: row.guia_telefone } : null
  };
}
async function attach(rows) {
  const found = await tours.forReservations(rows.map(r => String(r.id_reserva)));
  return rows.map(r => {
    const row = found.find(item => same(item.id_reserva, r.id_reserva));
    return row ? { ...r, passeio: clientView(row, r.status_codigo) } : r;
  });
}

module.exports = { request, accept, refuse, release, listForGuide, attach, situation, eligible, MAX_PENDING, MAX_DAYS_AHEAD };
