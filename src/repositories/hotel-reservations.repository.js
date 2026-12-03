'use strict';
// Reservas de quartos de um hotel, para o gestor vinculado (ou o ADMIN). Somente leitura.
// Uma linha por item; o serviço agrupa por reserva. Nunca seleciona CPF nem dados de pagamento externos.
const pool = require('../config/database');

const MAX_ROWS = 300;

async function forHotel(hotelId, { de, ate, status }, tx = pool) {
  const params = [hotelId, ate, de];
  if (status) params.push(status);
  const [rows] = await tx.execute(
    `SELECT r.id_reserva, r.codigo_confirmacao, r.checkin, r.checkout, r.quantidade_hospedes, r.valor_total, r.data_reserva,
            r.observacoes, sr.codigo AS status_codigo, i.quantidade, q.id_tipo_quarto, q.nome AS quarto_nome,
            u.nome AS hospede_nome, u.email AS hospede_email, u.telefone AS hospede_telefone
     FROM tb_reserva r
     JOIN tb_status_reserva sr ON sr.id_status_reserva = r.id_status_reserva
     JOIN tb_item_reserva i ON i.id_reserva = r.id_reserva
     JOIN tb_tipo_quarto q ON q.id_tipo_quarto = i.id_tipo_quarto
     JOIN tb_usuario u ON u.id_usuario = r.id_usuario
     WHERE q.id_hotel = ? AND r.checkin <= ? AND r.checkout >= ?${status ? ' AND sr.codigo = ?' : ''}
     ORDER BY r.checkin, r.id_reserva, i.id_item_reserva LIMIT ${MAX_ROWS}`, params);
  return rows;
}

module.exports = { forHotel, MAX_ROWS };
