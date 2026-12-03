'use strict';
const pool = require('../config/database');
const { fail } = require('../utils/errors');
const fields = { CLIENTE: 'id_usuario_alvo', HOTEL: 'id_hotel_alvo', GUIA: 'id_guia_alvo' };
// Somente penalidades novas, vinculadas a decisão humana, produzem efeitos.
// A vigência independe de jobs e nunca altera o estado administrativo/editorial.
function predicate(type, expression) {
  if (!fields[type] || !/^[a-z_][a-z0-9_.]*$/.test(expression)) throw new Error('Alvo SQL interno invalido');
  return `NOT EXISTS (SELECT 1 FROM tb_penalidade pn JOIN tb_ocorrencia oc ON oc.id_ocorrencia=pn.id_ocorrencia
    JOIN tb_ocorrencia_analise da ON da.id_analise=pn.id_decisao AND da.id_ocorrencia=oc.id_ocorrencia AND da.status='PROCEDENTE'
    WHERE oc.tipo_alvo='${type}' AND oc.${fields[type]}=${expression} AND pn.status='ATIVA'
    AND pn.data_aplicacao<=UTC_TIMESTAMP(6) AND (pn.tipo='BLOQUEIO' OR
    (pn.tipo='SUSPENSAO_TEMPORARIA' AND pn.data_fim_suspensao>UTC_TIMESTAMP(6))))`.replace(/\s+/g,' ');
}
// Ordem global: barreira -> ator -> quarto/guia -> reserva -> contratação/pagamento.
// Mutações de negócio compartilham a barreira; aplicação/revogação a bloqueiam exclusivamente.
async function guard(tx, exclusive = false) {
  const [rows]=await tx.execute(`SELECT id FROM tb_workflow_control WHERE id=1 ${exclusive ? 'FOR UPDATE' : 'FOR SHARE'}`);
  if (!rows.length) fail(503,'MIGRACAO_PENDENTE','Controle de decisoes indisponivel');
}
async function blocked(type, id, tx = pool) {
  const [rows] = await tx.execute(`SELECT 1 AS permitido FROM (SELECT ? AS alvo) t WHERE ${predicate(type,'t.alvo')}`, [id]);
  return !rows.length;
}
async function assertAllowed(type, id, tx = pool) {
  if (await blocked(type,id,tx)) fail(409,'RESTRICAO_VIGENTE','Este alvo possui uma restricao vigente; novas contratacoes e publicacoes estao indisponiveis');
}
async function reservationAllowed(r, tx = pool) {
  if (await blocked('CLIENTE',r.id_usuario,tx)) return false;
  const [hotels] = await tx.execute('SELECT DISTINCT q.id_hotel FROM tb_item_reserva i JOIN tb_tipo_quarto q USING(id_tipo_quarto) WHERE i.id_reserva=?',[r.id_reserva]);
  for (const row of hotels) if (await blocked('HOTEL',row.id_hotel,tx)) return false;
  const [guides] = await tx.execute('SELECT id_guia FROM tb_reserva_guia WHERE id_reserva=?',[r.id_reserva]);
  for (const row of guides) if (await blocked('GUIA',row.id_guia,tx)) return false;
  return true;
}
module.exports = { predicate, guard, blocked, assertAllowed, reservationAllowed };
