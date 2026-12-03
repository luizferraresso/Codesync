'use strict';
const pool = require('../config/database');
async function find(id, tx = pool, lock = false) {
  const [rows] = await tx.execute(
    `SELECT r.*, sr.codigo AS status_codigo FROM tb_reserva r
     JOIN tb_status_reserva sr ON sr.id_status_reserva = r.id_status_reserva
     WHERE r.id_reserva = ? ${lock ? 'FOR UPDATE' : ''}`, [id]);
  return rows[0] || null;
}
async function listFor(user) {
  const isAdmin = user.tipo_usuario === 'ADMIN';
  const [rows] = await pool.execute(
    `SELECT r.*, sr.codigo AS status_codigo FROM tb_reserva r
     JOIN tb_status_reserva sr ON sr.id_status_reserva = r.id_status_reserva
     ${isAdmin ? '' : 'WHERE r.id_usuario = ?'}
     ORDER BY r.data_reserva DESC LIMIT 100`, isAdmin ? [] : [user.id_usuario]);
  return rows;
}
async function statusId(code, tx = pool) {
  const [rows] = await tx.execute('SELECT id_status_reserva FROM tb_status_reserva WHERE codigo = ?', [code]);
  if (!rows[0]) throw new Error(`Falta status de reserva: ${code}. Execute 02_seed.sql.`);
  return rows[0].id_status_reserva;
}
async function anyPayment(id, tx = pool) {
  const [rows] = await tx.execute('SELECT 1 FROM tb_pagamento WHERE id_reserva = ? LIMIT 1', [id]);
  return rows.length > 0;
}
// Quarto e hotel para cotar a reserva, com os campos de publicação dos dois.
// lock=true bloqueia o tipo de quarto (FOR UPDATE): serializa reservas e checkouts do mesmo quarto.
async function roomForBooking(id, tx = pool, lock = false) {
  const [rows] = await tx.execute(
    `SELECT q.id_tipo_quarto, q.id_hotel, q.nome, q.capacidade, q.valor_diaria, q.quantidade_disponivel, q.status,
            q.estado_publicacao, q.publicado_legado, h.nome AS hotel_nome, h.status AS hotel_status,
            h.estado_publicacao AS hotel_estado_publicacao, h.publicado_legado AS hotel_publicado_legado
     FROM tb_tipo_quarto q JOIN tb_hotel h ON h.id_hotel = q.id_hotel WHERE q.id_tipo_quarto = ?${lock ? ' FOR UPDATE OF q' : ''}`, [id]);
  return rows[0] || null;
}
async function items(id, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT i.id_item_reserva, i.id_tipo_quarto, i.quantidade, i.valor_diaria, i.valor_total,
            q.nome AS quarto_nome, q.id_hotel, h.nome AS hotel_nome
     FROM tb_item_reserva i JOIN tb_tipo_quarto q ON q.id_tipo_quarto = i.id_tipo_quarto
     JOIN tb_hotel h ON h.id_hotel = q.id_hotel WHERE i.id_reserva = ? ORDER BY i.id_item_reserva`, [id]);
  return rows;
}
// Pagamento mais recente da reserva (o fluxo de checkout mantém no máximo um PENDENTE).
async function latestPayment(id, tx = pool, lock = false) {
  const [rows] = await tx.execute(
    `SELECT p.id_pagamento, p.id_reserva, p.id_status_pagamento, p.valor, p.metodo, p.transacao_externa_id, p.data_pagamento, p.criado_em,
            s.codigo AS status_codigo
     FROM tb_pagamento p JOIN tb_status_pagamento s ON s.id_status_pagamento = p.id_status_pagamento
     WHERE p.id_reserva = ? ORDER BY p.id_pagamento DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`, [id]);
  return rows[0] || null;
}
async function settledPayment(id, tx=pool) {
  const [rows]=await tx.execute(`SELECT p.*,s.codigo AS status_codigo FROM tb_pagamento p JOIN tb_status_pagamento s USING(id_status_pagamento)
    WHERE p.id_reserva=? AND s.codigo IN ('APROVADO','ESTORNADO') ORDER BY p.id_pagamento DESC LIMIT 1`,[id]);
  return rows[0]||null;
}
// Um pagamento da reserva, para aplicar uma aprovação tardia numa tentativa anterior.
async function paymentById(id, reservaId, tx = pool, lock = false) {
  const [rows] = await tx.execute(
    `SELECT p.id_pagamento, p.id_reserva, p.id_status_pagamento, p.valor, p.metodo, p.transacao_externa_id, p.data_pagamento, p.criado_em,
            s.codigo AS status_codigo
     FROM tb_pagamento p JOIN tb_status_pagamento s ON s.id_status_pagamento = p.id_status_pagamento
     WHERE p.id_pagamento = ? AND p.id_reserva = ? ${lock ? 'FOR UPDATE' : ''}`, [id, reservaId]);
  return rows[0] || null;
}
// Pagamentos recentes da reserva (o mais novo primeiro), para conferir tentativas anteriores.
async function recentPayments(id, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT p.id_pagamento, p.id_status_pagamento, p.valor, p.criado_em, s.codigo AS status_codigo
     FROM tb_pagamento p JOIN tb_status_pagamento s ON s.id_status_pagamento = p.id_status_pagamento
     WHERE p.id_reserva = ? ORDER BY p.id_pagamento DESC LIMIT 20`, [id]);
  return rows;
}
async function paymentStatusId(code, tx = pool) {
  const [rows] = await tx.execute('SELECT id_status_pagamento FROM tb_status_pagamento WHERE codigo = ?', [code]);
  if (!rows[0]) throw new Error(`Falta status de pagamento: ${code}. Execute aws/02_status_basicos.sql.`);
  return rows[0].id_status_pagamento;
}
async function blockingPayment(id, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT 1 FROM tb_pagamento p JOIN tb_status_pagamento s ON s.id_status_pagamento = p.id_status_pagamento
     WHERE p.id_reserva = ? AND s.codigo IN ('PENDENTE','APROVADO') LIMIT 1`, [id]);
  return rows.length > 0;
}
// Hospedagem da reserva (hotel do primeiro item) com o endereço comercial, para a confirmação e o detalhe.
async function stay(id, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT h.id_hotel, h.nome, h.telefone, h.email, h.checkin_inicio, h.checkout_fim,
            e.rua, e.numero, e.complemento, e.bairro, e.cidade, e.estado, e.cep
     FROM tb_item_reserva i JOIN tb_tipo_quarto q ON q.id_tipo_quarto = i.id_tipo_quarto
     JOIN tb_hotel h ON h.id_hotel = q.id_hotel LEFT JOIN tb_endereco e ON e.id_hotel = h.id_hotel
     WHERE i.id_reserva = ? ORDER BY i.id_item_reserva LIMIT 1`, [id]);
  return rows[0] || null;
}
// Quando o pagamento aprovado mais recente foi registrado.
async function approvedAt(id, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT COALESCE(p.data_pagamento, p.criado_em) AS pago_em FROM tb_pagamento p
     JOIN tb_status_pagamento s ON s.id_status_pagamento = p.id_status_pagamento
     WHERE p.id_reserva = ? AND s.codigo = 'APROVADO' ORDER BY p.id_pagamento DESC LIMIT 1`, [id]);
  return rows[0]?.pago_em ?? null;
}
module.exports = { find, listFor, statusId, anyPayment, roomForBooking, items, latestPayment, paymentById, recentPayments, paymentStatusId, blockingPayment,
  stay, approvedAt, settledPayment };
