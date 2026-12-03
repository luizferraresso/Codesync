'use strict';
// Histórico de buscas na conta (tb_pesquisa, já existente no schema).
// Guarda só destino escolhido (bairro, cidade e UF), datas e hóspedes; nunca texto livre.
const pool = require('../config/database');
const { wrap } = require('../audit/mutation');
const MAX_HISTORY = 5;

// Formato canônico em tb_pesquisa.destino: "Bairro, Cidade/UF" ou "Cidade/UF".
// Cidade e bairro não aceitam vírgula nem barra (validação Zod), então a leitura é inequívoca.
const toDestino = ({ cidade, uf, bairro }) => `${bairro ? `${bairro}, ` : ''}${cidade}/${uf}`;
function fromDestino(destino) {
  const match = /^(?:([^,/]+), )?([^,/]+)\/([A-Z]{2})$/.exec(String(destino ?? ''));
  return match ? { cidade: match[2], uf: match[3], bairro: match[1] ?? null } : null;
}
const today = () => new Date().toISOString().slice(0, 10);

async function list(user) {
  const [rows] = await pool.execute(
    `SELECT id_pesquisa, destino, checkin, checkout, hospedes FROM tb_pesquisa WHERE id_usuario = ?
     ORDER BY data_pesquisa DESC, id_pesquisa DESC LIMIT ${MAX_HISTORY}`, [user.id_usuario]);
  // Buscas com check-in vencido não podem ser repetidas: ficam fora da lista.
  return rows.map(row => ({ row, place: fromDestino(row.destino) }))
    .filter(({ row, place }) => place && String(row.checkin).slice(0, 10) > today())
    .map(({ row, place }) => ({ id_pesquisa: String(row.id_pesquisa), ...place,
      checkin: String(row.checkin).slice(0, 10), checkout: String(row.checkout).slice(0, 10), hospedes: Number(row.hospedes) }));
}

async function save(user, data) {
  const destino = toDestino(data);
  const values = [user.id_usuario, destino, data.checkin, data.checkout, data.hospedes];
  // A mesma busca não se repete: a anterior sai e a nova entra no topo.
  await pool.execute('DELETE FROM tb_pesquisa WHERE id_usuario = ? AND destino = ? AND checkin = ? AND checkout = ? AND hospedes = ?', values);
  await pool.execute('INSERT INTO tb_pesquisa (id_usuario, destino, checkin, checkout, hospedes) VALUES (?, ?, ?, ?, ?)', values);
  // Só as últimas MAX_HISTORY ficam guardadas.
  await pool.execute(
    `DELETE FROM tb_pesquisa WHERE id_usuario = ? AND id_pesquisa NOT IN (
       SELECT id_pesquisa FROM (SELECT id_pesquisa FROM tb_pesquisa WHERE id_usuario = ?
         ORDER BY data_pesquisa DESC, id_pesquisa DESC LIMIT ${MAX_HISTORY}) recentes)`, [user.id_usuario, user.id_usuario]);
  return list(user);
}

async function clear(user) {
  const [result] = await pool.execute('DELETE FROM tb_pesquisa WHERE id_usuario = ?', [user.id_usuario]);
  return { apagadas: Number(result.affectedRows || 0) };
}

// Auditoria no domínio USUARIO (a própria conta), sem gravar o destino nem as datas no log.
// O bloqueio da linha do usuário (snapshot "antes") serializa buscas simultâneas da mesma conta.
const own = event => user => ({ event, actor: user, beforeId: user.id_usuario, identify: () => user.id_usuario });
module.exports = { list, toDestino, fromDestino, MAX_HISTORY,
  save: wrap(save, own('PESQUISA_REGISTRADA')),
  clear: wrap(clear, own('HISTORICO_PESQUISA_APAGADO')) };
