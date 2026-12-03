'use strict';
const pool = require('../config/database');
// tb_favorito já existe no schema base (PK id_usuario,id_hotel); nenhuma migração é necessária.
async function list(userId) {
  const [rows] = await pool.execute(
    `SELECT id_hotel, data_adicao FROM tb_favorito WHERE id_usuario = ? AND ${require('../services/restriction.service').predicate('HOTEL','tb_favorito.id_hotel')}
     ORDER BY data_adicao DESC, id_hotel DESC`, [userId]);
  return rows.map(row => ({ id_hotel: String(row.id_hotel), data_adicao: row.data_adicao }));
}
async function count(userId) {
  const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM tb_favorito WHERE id_usuario = ?', [userId]);
  return Number(rows[0]?.total || 0);
}
// INSERT IGNORE torna a operação idempotente: favoritar duas vezes não gera erro nem duplicata.
async function add(userId, hotelId) {
  const [result] = await pool.execute('INSERT IGNORE INTO tb_favorito (id_usuario, id_hotel) VALUES (?, ?)', [userId, hotelId]);
  return result.affectedRows > 0;
}
async function remove(userId, hotelId) {
  const [result] = await pool.execute('DELETE FROM tb_favorito WHERE id_usuario = ? AND id_hotel = ?', [userId, hotelId]);
  return result.affectedRows > 0;
}
module.exports = { list, count, add, remove };
