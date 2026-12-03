'use strict';
// Reservas do hotel na Área do gestor: só o gestor com vínculo ativo (tb_admin_hotel) e o ADMIN.
// Contatos do hóspede (nome completo, e-mail e telefone) só em reservas pagas; nas demais, o primeiro nome.
// Somente leitura: não altera status nem pagamento.
const { fail } = require('../utils/errors');
const professional = require('../repositories/professional.repository');
const repository = require('../repositories/hotel-reservations.repository');

const DAY = 86400000;
const MAX_SPAN_DAYS = 366;
const MAX_RESERVATIONS = 100;
const STATUS = ['PENDENTE', 'CONFIRMADA', 'CANCELADA', 'CONCLUIDA', 'NAO_COMPARECEU'];
const PAID = ['CONFIRMADA', 'CONCLUIDA'];
const ALLOWED = ['de', 'ate', 'status'];

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const blank = value => value === undefined || value === '';
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'Hóspede';

// Padrão: dos últimos 30 dias até 180 dias à frente (chegadas recentes e próximas).
function filters(query = {}) {
  const extra = Object.keys(query).filter(key => !ALLOWED.includes(key));
  if (extra.length) fail(422, 'DADOS_INVALIDOS', 'Filtro desconhecido');
  for (const key of ['de', 'ate']) if (!blank(query[key]) && !validDate(query[key])) fail(422, 'DADOS_INVALIDOS', 'Data invalida (use AAAA-MM-DD)');
  if (!blank(query.status) && !STATUS.includes(query.status)) fail(422, 'DADOS_INVALIDOS', 'Situacao invalida');
  const de = blank(query.de) ? addDays(today(), -30) : query.de;
  const ate = blank(query.ate) ? addDays(de, 210) : query.ate;
  if (ate < de) fail(422, 'DADOS_INVALIDOS', 'A data final deve ser igual ou posterior a inicial');
  if ((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DAY > MAX_SPAN_DAYS)
    fail(422, 'DADOS_INVALIDOS', `O periodo pode ter no maximo ${MAX_SPAN_DAYS} dias`);
  return { de, ate, status: blank(query.status) ? null : query.status };
}

async function authorize(user, hotelId) {
  if (!['GESTOR_HOSPEDAGEM', 'ADMIN'].includes(user.tipo_usuario)) fail(403, 'ACESSO_NEGADO', 'Perfil sem acesso a esta area');
  const hotel = await professional.find('hoteis', hotelId);
  // Hotel de outro gestor responde como inexistente (não revela que existe).
  if (!hotel || (user.tipo_usuario !== 'ADMIN' && !await professional.managesHotel(user.id_usuario, hotelId)))
    fail(404, 'NAO_ENCONTRADO', 'Hospedagem nao encontrada');
  return hotel;
}

function view(row) {
  const paid = PAID.includes(row.status_codigo);
  return {
    id_reserva: String(row.id_reserva), codigo_confirmacao: row.codigo_confirmacao, status_codigo: row.status_codigo,
    checkin: String(row.checkin).slice(0, 10), checkout: String(row.checkout).slice(0, 10),
    quantidade_hospedes: Number(row.quantidade_hospedes), valor_total: row.valor_total, solicitada_em: row.data_reserva,
    observacoes: paid ? row.observacoes ?? null : null, pago: paid, quartos: [],
    hospede: paid ? { nome: row.hospede_nome, email: row.hospede_email ?? null, telefone: row.hospede_telefone ?? null }
      : { nome: firstName(row.hospede_nome) }
  };
}

async function list(user, hotelId, query) {
  const period = filters(query);
  const hotel = await authorize(user, hotelId);
  const byId = new Map();
  for (const row of await repository.forHotel(hotelId, period)) {
    const key = String(row.id_reserva);
    if (!byId.has(key)) {
      if (byId.size >= MAX_RESERVATIONS) break;
      byId.set(key, view(row));
    }
    byId.get(key).quartos.push({ id_tipo_quarto: String(row.id_tipo_quarto), nome: row.quarto_nome, quantidade: Number(row.quantidade) });
  }
  return { hotel: { id_hotel: String(hotel.id_hotel), nome: hotel.nome, checkin_inicio: hotel.checkin_inicio ?? null, checkout_fim: hotel.checkout_fim ?? null },
    filtros: period, hoje: today(), items: [...byId.values()], limite: MAX_RESERVATIONS };
}

module.exports = { list, filters, MAX_SPAN_DAYS, STATUS };
