'use strict';
const matches=require('../audit/event-facts');
const {ApiError}=require('../utils/errors');
async function insert(event,refs,tx) {
  const columns=['id_usuario','perfil','acao','operacao','entidade','id_registro','resultado','motivo','origem','detalhes',
    'event_id','request_id','operation_id','evento','actor_id','actor_id_original','actor_profile','subject_id','subject_id_original',
    'entidade_id_original','hotel_id_original','ocorrido_em','metadados','diff'];
  const metadata=JSON.stringify(event.metadata),diff=JSON.stringify(event.safeChanges);
  const values=[refs.actor,event.actorProfile,event.event,event.operation,event.domain,event.entityId,event.result,event.reason,event.origin,metadata,
    event.eventId,event.requestId,event.operationId,event.event,refs.actor,event.actorId,event.actorProfile,refs.subject,event.subjectId,
    event.entityId,event.hotelId,event.occurredAt,metadata,diff];
  await tx.execute(`INSERT INTO tb_log (${columns.join(',')}) VALUES (${values.map(()=>'?').join(',')}) ON DUPLICATE KEY UPDATE event_id=event_id`,values);
  const [rows]=await tx.execute('SELECT evento,resultado,entidade_id_original,actor_id_original,actor_profile,subject_id_original,hotel_id_original,origem,motivo,diff FROM tb_log WHERE event_id=? FOR UPDATE',[event.eventId]);
  if(!matches(rows[0],event))throw new ApiError(409,'AUDIT_EVENT_CONFLICT','Identificador de auditoria reutilizado');
}
module.exports={insert};
