'use strict';
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');
const repository = require('../repositories/reservation-history.repository');
const contexts = require('./reservation-context.service');
const { id } = require('../validators/reservation-context.schemas');
const querySchema = z.object({ cursor: z.string().max(2048).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }).strict();
const position = z.object({ time: z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/), source: z.enum(['RESERVA','PAGAMENTO','ESTORNO']), id });
const cursorSchema = z.object({ reservation: id, user: id, role: z.string(), marks: z.object({ reserva: z.string().regex(/^\d+$/), pagamento: z.string().regex(/^\d+$/), estorno: z.string().regex(/^\d+$/) }), position });
const tokens = { algorithms: ['HS256'], issuer: 'hospedja', audience: 'reservation-history' };
const names = { PENDENTE: 'Pendente', CONFIRMADA: 'Reserva confirmada', CANCELADA: 'Reserva cancelada', CONCLUIDA: 'Conclusão registrada', NAO_COMPARECEU: 'Não comparecimento registrado',
  APROVADO: 'Pagamento aprovado', RECUSADO: 'Pagamento recusado', EXPIRADO: 'Tentativa de pagamento expirada', ESTORNADO: 'Pagamento estornado' };
const tours = { PASSEIO_ACEITO: 'Passeio aceito pelo guia', PASSEIO_SOLICITADO: 'Passeio solicitado', PASSEIO_RECUSADO: 'Passeio recusado pelo guia', PASSEIO_LIBERADO_PELO_GUIA: 'Data liberada pelo guia' };
const refunds = { PENDENTE: 'Execução pendente', PROCESSANDO: 'Envio ao provedor em andamento', RESULTADO_DESCONHECIDO: 'Resultado ainda desconhecido', CONFIRMADA: 'Reembolso confirmado', FALHA: 'Falha na execução', CONCILIACAO_NECESSARIA: 'Conciliação necessária' };
function entry(row, ownerId) {
  let label;
  if (row.fonte === 'ESTORNO') {
    const decision = { SOLICITADA: 'Pedido de estorno registrado', APROVADA: 'Estorno autorizado', RECUSADA: 'Estorno recusado' }[row.estado] || 'Situação do estorno registrada';
    label = decision + ' · ' + (refunds[row.execucao] || 'Execução não informada');
  } else label = tours[row.acao] || (row.estado === 'PENDENTE' ? row.fonte === 'PAGAMENTO' ? 'Pagamento pendente' : 'Reserva pendente registrada' : names[row.estado]) || 'Situação registrada';
  if (Number(row.simulacao)) label += ' · simulação local';
  return { id: row.fonte + ':' + row.id, source: row.fonte, status: row.estado, execution: row.execucao || null,
    label, occurredAt: String(row.momento).replace(' ', 'T') + 'Z',
    actor: row.ator == null ? 'Sistema ou autor não registrado' : String(row.ator) === String(ownerId) ? 'Titular da reserva' : 'Equipe responsável',
    value: row.valor == null ? null : String(row.valor), simulation: Boolean(Number(row.simulacao)) };
}
async function read(user, reservationId, query = {}) {
  // Mesma autorizacao do detalhe; gestores nao recebem privilegio adicional por possuirem hotel.
  const reservation = await require('./reservation.service').get(user, reservationId);
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) throw new ApiError(422, 'DADOS_INVALIDOS', 'Paginação do histórico inválida');
  let decoded;
  if (parsed.data.cursor) {
    try { decoded = cursorSchema.parse(jwt.verify(parsed.data.cursor, env.JWT_SECRET, tokens)); }
    catch { throw new ApiError(422, 'CURSOR_INVALIDO', 'Cursor inválido; atualize o histórico'); }
    if (decoded.reservation !== String(reservationId) || decoded.user !== String(user.id_usuario) || decoded.role !== user.tipo_usuario)
      throw new ApiError(422, 'CURSOR_INVALIDO', 'Cursor pertence a outra consulta');
  }
  const marks = decoded?.marks || await repository.watermarks(reservationId);
  const rows = await repository.page(reservationId, marks, decoded?.position, parsed.data.limit + 1);
  const selected = rows.slice(0, parsed.data.limit), last = selected.at(-1);
  const nextCursor = rows.length > parsed.data.limit && last ? jwt.sign({ reservation: String(reservationId), user: String(user.id_usuario), role: user.tipo_usuario,
    marks, position: { time: last.momento, source: last.fonte, id: String(last.id) } }, env.JWT_SECRET,
  { algorithm: 'HS256', issuer: 'hospedja', audience: 'reservation-history', expiresIn: '30m' }) : null;
  return { reservationId: String(reservationId), context: await contexts.read(reservationId, reservation.status_codigo),
    items: selected.map(row => entry(row, reservation.id_usuario)), nextCursor,
    incomplete: marks.reserva === '0', source: 'HISTORICOS_REGISTRADOS' };
}
module.exports = { read, entry };
