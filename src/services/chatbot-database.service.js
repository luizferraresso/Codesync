'use strict';
const pool = require('../config/database');
const { published } = require('../repositories/professional.repository');
async function buscarHoteis(cidade = null) {
  const [rows] = await pool.execute(`SELECT h.id_hotel,h.nome,h.categoria,h.classificacao,
    LEFT(h.descricao,500) AS descricao,h.comodidades,e.cidade,e.estado,
    (SELECT MIN(q.valor_diaria) FROM tb_tipo_quarto q WHERE q.id_hotel=h.id_hotel AND q.status='DISPONIVEL' AND ${published('q')}) AS diaria_minima
    FROM tb_hotel h LEFT JOIN tb_endereco e ON e.id_hotel=h.id_hotel
    WHERE h.status='ATIVO' AND ${published('h')} ${cidade ? 'AND e.cidade = ?' : ''}
    ORDER BY h.nome,h.id_hotel`, cidade ? [cidade] : []);
  return rows;
}
module.exports = { buscarHoteis };
