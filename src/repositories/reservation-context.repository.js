'use strict';
const pool = require('../config/database');
async function live(id, tx = pool) {
  const [reservations] = await tx.execute('SELECT checkin,checkout,quantidade_hospedes,valor_total,taxas FROM tb_reserva WHERE id_reserva=?', [id]);
  if (!reservations[0]) return null;
  // Leitura MVCC da mesma transacao: nao acrescenta locks de hotel depois dos locks de quarto/reserva.
  const [items] = await tx.execute(`SELECT i.id_item_reserva,i.id_tipo_quarto,i.quantidade,i.valor_diaria,i.valor_total,
    q.nome AS quarto,q.versao AS quarto_versao,h.id_hotel,h.nome AS hotel,h.versao AS hotel_versao,
    h.checkin_inicio,h.checkout_fim,e.rua,e.numero,e.complemento,e.bairro,e.cidade,e.estado,e.cep
    FROM tb_item_reserva i JOIN tb_tipo_quarto q USING(id_tipo_quarto) JOIN tb_hotel h ON h.id_hotel=q.id_hotel
    LEFT JOIN tb_endereco e ON e.id_hotel=h.id_hotel WHERE i.id_reserva=? ORDER BY i.id_item_reserva`, [id]);
  const [tours] = await tx.execute(`SELECT rg.id_reserva_guia,rg.id_guia,rg.data_servico,rg.horario_inicio,rg.horario_fim,
    g.nome,g.versao FROM tb_reserva_guia rg JOIN tb_guia g USING(id_guia) WHERE rg.id_reserva=? ORDER BY rg.id_reserva_guia`, [id]);
  return { reservation: reservations[0], items, tours };
}
async function latest(id, tx = pool) {
  const [rows] = await tx.execute('SELECT id_contexto,id_reserva,versao,capturado_em,conteudo FROM tb_reserva_contexto WHERE id_reserva=? ORDER BY versao DESC LIMIT 1', [id]);
  return rows[0] || null;
}
async function byId(id, reservationId, tx = pool) {
  const [rows] = await tx.execute('SELECT id_contexto,id_reserva,versao,capturado_em,conteudo FROM tb_reserva_contexto WHERE id_contexto=? AND id_reserva=?', [id, reservationId]);
  return rows[0] || null;
}
async function insert(id, content, tx) {
  await tx.execute('INSERT INTO tb_reserva_contexto (id_reserva,versao,conteudo) VALUES (?,1,?)', [id, JSON.stringify(content)]);
  return latest(id, tx);
}
async function reservationId(domain, entityId, tx = pool) {
  if (!entityId) return null;
  if (domain === 'RESERVA') return String(entityId);
  if (domain !== 'PAGAMENTO') return null;
  const [rows] = await tx.execute('SELECT id_reserva FROM tb_pagamento WHERE id_pagamento=?', [entityId]);
  return rows[0] ? String(rows[0].id_reserva) : null;
}
module.exports = { live, latest, byId, insert, reservationId };
