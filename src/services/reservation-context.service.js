'use strict';
const repository = require('../repositories/reservation-context.repository');
const { schema } = require('../validators/reservation-context.schemas');
const iso = value => value ? String(value).replace(' ', 'T').replace(/Z$/, '') + 'Z' : null;
const nullable = value => value == null ? null : String(value);
const place = row => ({ bairro: nullable(row.bairro), cidade: nullable(row.cidade), uf: nullable(row.estado) });
function content(data) {
  const r = data.reservation;
  if (data.tours.length > 1 || (data.tours.length && data.items.length)) throw new Error('RESERVA_CONTEXTO_AMBIGUO');
  return schema.parse({ schemaVersion: 1, tipo: data.tours.length ? 'PASSEIO' : data.items.length ? 'HOSPEDAGEM' : 'RASCUNHO',
    checkin: r.checkin, checkout: r.checkout, hospedes: Number(r.quantidade_hospedes), valor: r.valor_total, taxas: r.taxas,
    itens: data.items.map(i => ({ id: String(i.id_item_reserva), quartoId: String(i.id_tipo_quarto), hotelId: String(i.id_hotel),
      hotel: i.hotel, quarto: i.quarto, hotelVersao: Number(i.hotel_versao), quartoVersao: Number(i.quarto_versao),
      quantidade: Number(i.quantidade), diaria: i.valor_diaria, valor: i.valor_total, localizacao: place(i),
      endereco: i.rua ? { ...place(i), rua: nullable(i.rua), numero: nullable(i.numero), complemento: nullable(i.complemento), cep: nullable(i.cep) } : null,
      entrada: nullable(i.checkin_inicio), saida: nullable(i.checkout_fim), fuso: null })),
    passeio: data.tours[0] ? { id: String(data.tours[0].id_reserva_guia), guiaId: String(data.tours[0].id_guia),
      guia: data.tours[0].nome, guiaVersao: Number(data.tours[0].versao), data: data.tours[0].data_servico,
      inicio: nullable(data.tours[0].horario_inicio), fim: nullable(data.tours[0].horario_fim), local: null, fuso: null } : null });
}
function stored(row) {
  const data = schema.parse(typeof row.conteudo === 'string' ? JSON.parse(row.conteudo) : row.conteudo);
  return { reservationId: String(row.id_reserva), source: 'HISTORICO', version: Number(row.versao), capturedAt: iso(row.capturado_em), data };
}
async function capture(id, tx) {
  const active = require('../audit/context').transactions.getStore();
  if (!active) throw new Error('Contexto exige transacao ativa');
  // O pool empresta proxies de conexao aos servicos legados; a captura usa sempre a transacao real.
  tx = active;
  if (await repository.latest(id, tx)) throw new Error('Contexto ja capturado; nao sobrescrever historico');
  const current = await repository.live(id, tx);
  if (!current) throw new Error('Reserva nao encontrada para captura');
  return stored(await repository.insert(id, content(current), tx));
}
function redact(view, status) {
  if (!view) return null;
  const paid = ['CONFIRMADA', 'CONCLUIDA'].includes(status);
  return { ...view, data: { ...view.data, itens: view.data.itens.map(item => ({ ...item, endereco: paid ? item.endereco : null })) } };
}
async function read(id, status, ref = undefined, tx = undefined) {
  // ref=null significa evento antigo sem referencia: nunca associar um snapshot posterior a esse evento.
  const row = ref === null ? null : ref ? await repository.byId(ref.id, id, tx) : await repository.latest(id, tx);
  if (row && (!ref || Number(row.versao) === ref.version)) return redact(stored(row), status);
  const current = await repository.live(id, tx);
  return current ? redact({ reservationId: String(id), source: 'CADASTRO_ATUAL', version: null, capturedAt: null, data: content(current) }, status) : null;
}
async function enrich(event, tx) {
  if (event.result !== 'SUCESSO' || !['RESERVA', 'PAGAMENTO'].includes(event.domain) || !event.entityId) return;
  const id = await repository.reservationId(event.domain, event.entityId, tx);
  if (!id) return;
  const row = await repository.latest(id, tx);
  if (!row) return; // Legado preservado: nao fabricar contexto retroativo.
  const view = stored(row);
  event.metadata.reservation_context = { id: String(row.id_contexto), version: view.version, reservationId: id };
  const hotels = [...new Set(view.data.itens.map(i => i.hotelId))];
  event.hotelId = hotels.length === 1 ? hotels[0] : null;
}
module.exports = { capture, read, enrich, content, stored, redact };
