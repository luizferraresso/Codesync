'use strict';
// Passeios com guia: cada contratação é uma tb_reserva própria (sem quarto) + uma tb_reserva_guia.
// "Dia ocupado" = contratação CONFIRMADA (aceita pelo guia) de uma reserva não cancelada.
const pool = require('../config/database');

const GUIDE_COLUMNS = `g.id_guia, g.id_usuario, g.nome, g.tipo_guia, g.status, g.status_aprovacao, g.estado_publicacao,
  g.publicado_legado, g.valor_diaria`;

// Bloqueia a linha do guia: serializa solicitações e aceites do mesmo guia (o índice de data não é único).
async function lockGuide(id, tx) {
  const [rows] = await tx.execute(`SELECT ${GUIDE_COLUMNS} FROM tb_guia g WHERE g.id_guia = ? FOR UPDATE`, [id]);
  return rows[0] || null;
}
async function guideOfUser(userId, tx = pool, lock = false) {
  const [rows] = await tx.execute(`SELECT ${GUIDE_COLUMNS} FROM tb_guia g WHERE g.id_usuario = ? ${lock ? 'FOR UPDATE' : ''}`, [userId]);
  return rows[0] || null;
}
// Serializa as solicitações do mesmo cliente (limite de pendentes).
async function lockUser(id, tx) {
  const [rows] = await tx.execute('SELECT id_usuario FROM tb_usuario WHERE id_usuario = ? FOR UPDATE', [id]);
  return rows[0] || null;
}
async function dayTaken(guideId, date, tx) {
  const [rows] = await tx.execute(
    `SELECT 1 FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE rg.id_guia = ? AND rg.data_servico = ? AND rg.status = 'CONFIRMADA' AND s.codigo <> 'CANCELADA' LIMIT 1`, [guideId, date]);
  return rows.length > 0;
}
async function openRequestOf(userId, guideId, date, tx) {
  const [rows] = await tx.execute(
    `SELECT 1 FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE r.id_usuario = ? AND rg.id_guia = ? AND rg.data_servico = ? AND rg.status IN ('PENDENTE','CONFIRMADA')
       AND s.codigo <> 'CANCELADA' LIMIT 1`, [userId, guideId, date]);
  return rows.length > 0;
}
// Solicitações ainda sem resposta e com data futura (as vencidas não ocupam o limite do cliente).
async function pendingCount(userId, today, tx) {
  const [rows] = await tx.execute(
    `SELECT COUNT(*) AS total FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE r.id_usuario = ? AND rg.status = 'PENDENTE' AND s.codigo = 'PENDENTE' AND rg.data_servico > ?`, [userId, today]);
  return Number(rows[0]?.total || 0);
}
async function insert(data, tx) {
  const [result] = await tx.execute(
    `INSERT INTO tb_reserva_guia (id_reserva,id_guia,data_servico,horario_inicio,horario_fim,valor,status)
     VALUES (?,?,?,?,?,?,'PENDENTE')`,
    [data.id_reserva, data.id_guia, data.data_servico, data.horario_inicio ?? null, data.horario_fim ?? null, data.valor]);
  return String(result.insertId);
}
// Contratação com a reserva e o status dela. lock=true bloqueia as duas linhas (reserva antes da contratação).
async function booking(id, tx = pool, lock = false) {
  if (lock) {
    const [ids] = await tx.execute('SELECT id_reserva FROM tb_reserva_guia WHERE id_reserva_guia = ?', [id]);
    if (!ids[0]) return null;
    await tx.execute('SELECT id_reserva FROM tb_reserva WHERE id_reserva = ? FOR UPDATE', [ids[0].id_reserva]);
  }
  const [rows] = await tx.execute(
    `SELECT rg.id_reserva_guia, rg.id_reserva, rg.id_guia, rg.data_servico, rg.horario_inicio, rg.horario_fim, rg.valor, rg.status,
            r.id_usuario, r.id_status_reserva, s.codigo AS reserva_status
     FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE rg.id_reserva_guia = ? ${lock ? 'FOR UPDATE' : ''}`, [id]);
  return rows[0] || null;
}
// Outras solicitações PENDENTE do mesmo guia e dia (recusadas automaticamente no aceite).
async function pendingSameDay(guideId, date, exceptId, tx) {
  const [rows] = await tx.execute(
    `SELECT rg.id_reserva_guia FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE rg.id_guia = ? AND rg.data_servico = ? AND rg.status = 'PENDENTE' AND s.codigo = 'PENDENTE' AND rg.id_reserva_guia <> ?
     ORDER BY r.id_reserva`, [guideId, date, exceptId]);
  return rows.map(row => String(row.id_reserva_guia));
}
async function setStatus(id, status, tx) {
  await tx.execute('UPDATE tb_reserva_guia SET status = ? WHERE id_reserva_guia = ?', [status, id]);
}
// Cancelamento da reserva pelo cliente: encerra a contratação junto.
async function cancelForReservation(reservaId, tx) {
  const [result] = await tx.execute(
    "UPDATE tb_reserva_guia SET status = 'CANCELADA' WHERE id_reserva = ? AND status IN ('PENDENTE','CONFIRMADA')", [reservaId]);
  return result.affectedRows || 0;
}
// Visão do cliente: guia e, só depois do pagamento confirmado, os contatos do guia.
async function forReservations(ids, tx = pool) {
  if (!ids.length) return [];
  const [rows] = await tx.execute(
    `SELECT rg.id_reserva_guia, rg.id_reserva, rg.id_guia, g.nome AS guia_nome, rg.data_servico, rg.horario_inicio, rg.horario_fim,
            rg.valor, rg.status, COALESCE(g.email, u.email) AS guia_email, COALESCE(g.telefone, u.telefone) AS guia_telefone
     FROM tb_reserva_guia rg JOIN tb_guia g ON g.id_guia = rg.id_guia LEFT JOIN tb_usuario u ON u.id_usuario = g.id_usuario
     WHERE rg.id_reserva IN (${ids.map(() => '?').join(',')}) ORDER BY rg.id_reserva_guia`, ids);
  return rows;
}
// Visão do guia: as contratações dele, com o cliente (contatos só depois do pagamento).
async function forGuide(guideId, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT rg.id_reserva_guia, rg.id_reserva, rg.data_servico, rg.horario_inicio, rg.horario_fim, rg.valor, rg.status,
            s.codigo AS reserva_status, r.quantidade_hospedes, r.observacoes, r.data_reserva,
            u.nome AS cliente_nome, u.email AS cliente_email, u.telefone AS cliente_telefone
     FROM tb_reserva_guia rg JOIN tb_reserva r ON r.id_reserva = rg.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     JOIN tb_usuario u ON u.id_usuario = r.id_usuario
     WHERE rg.id_guia = ? ORDER BY rg.data_servico DESC, rg.id_reserva_guia DESC LIMIT 100`, [guideId]);
  return rows;
}
async function forReservation(reservaId, tx = pool) {
  const [rows] = await tx.execute(
    `SELECT rg.id_reserva_guia, rg.id_guia, rg.status, rg.data_servico, g.nome AS guia_nome
     FROM tb_reserva_guia rg JOIN tb_guia g ON g.id_guia = rg.id_guia WHERE rg.id_reserva = ? ORDER BY rg.id_reserva_guia LIMIT 1`, [reservaId]);
  return rows[0] || null;
}
module.exports = { lockGuide, guideOfUser, lockUser, dayTaken, openRequestOf, pendingCount, insert, booking, pendingSameDay,
  setStatus, cancelForReservation, forReservations, forGuide, forReservation };
