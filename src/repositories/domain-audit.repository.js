'use strict';
const domains = require('../audit/domains');
const context = require('../audit/context');
const { ApiError } = require('../utils/errors');
const { isDeepStrictEqual } = require('node:util');
async function liveId(tx, table, pk, id) {
  if (id === null) return null;
  const [rows] = await tx.execute(`SELECT ${pk} FROM ${table} WHERE ${pk}=? FOR SHARE`, [id]);
  return rows.length ? id : null;
}
async function insert(event, tx) {
  if (!tx || context.transactions.getStore() !== tx) throw new Error('Auditoria exige transacao ativa');
  const cfg = domains[event.domain];
  if (!cfg) throw new Error('Dominio de auditoria desconhecido');
  const actor = await liveId(tx, 'tb_usuario', 'id_usuario', event.actorId);
  const subject = await liveId(tx, 'tb_usuario', 'id_usuario', event.subjectId);
  const entity = await liveId(tx, cfg.entityTable, cfg.entityPk, event.entityId);
  const columns = [cfg.entityColumn,'id_usuario','acao','event_id','request_id','operation_id','evento','resultado','motivo','origem',
    'actor_id','actor_id_original','actor_profile','subject_id','subject_id_original','entidade_id_original','hotel_id_original','ocorrido_em','metadados','diff'];
  const values = [entity,actor,['INSERT','UPDATE','DELETE'].includes(event.operation)?event.operation:null,
    event.eventId,event.requestId,event.operationId,event.event,event.result,event.reason,event.origin,
    actor,event.actorId,event.actorProfile,subject,event.subjectId,event.entityId,event.hotelId,event.occurredAt,
    JSON.stringify(event.metadata),JSON.stringify(event.safeChanges)];
  await tx.execute(`INSERT INTO ${cfg.table} (${columns.join(',')}) VALUES (${values.map(()=>'?').join(',')})
    ON DUPLICATE KEY UPDATE event_id=event_id`, values);
  const [rows] = await tx.execute(`SELECT evento,resultado,entidade_id_original,actor_id_original,motivo,diff,operation_id
    FROM ${cfg.table} WHERE event_id=? FOR UPDATE`, [event.eventId]);
  const saved = rows[0];
  const diff = saved && (typeof saved.diff === 'string' ? JSON.parse(saved.diff) : saved.diff);
  if (!saved || saved.evento !== event.event || saved.resultado !== event.result ||
      String(saved.entidade_id_original) !== String(event.entityId) || String(saved.actor_id_original) !== String(event.actorId) ||
      saved.motivo !== event.reason || !isDeepStrictEqual(diff,event.safeChanges)) {
    throw new ApiError(409,'AUDIT_EVENT_CONFLICT','Identificador de auditoria reutilizado');
  }
  return {domain:event.domain,eventId:event.eventId};
}
module.exports = { insert };
