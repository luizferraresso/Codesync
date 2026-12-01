'use strict';
const domains=require('../audit/domains');
const matches=require('../audit/event-facts');
async function live(tx,table,pk,id) {
  if(id===null)return null;
  const [rows]=await tx.execute(`SELECT ${pk} FROM ${table} WHERE ${pk}=? FOR SHARE`,[id]);return rows.length?id:null;
}
async function insert(event,tx) {
  const cfg=Object.hasOwn(domains,event.domain)?domains[event.domain]:null;
  if(!cfg)throw new Error('UNKNOWN_BACKFILL_DOMAIN');
  const [existing]=await tx.execute(`SELECT evento,resultado,entidade_id_original,actor_id_original,actor_profile,subject_id_original,
    hotel_id_original,origem,motivo,diff,legacy_source,legacy_id_log FROM ${cfg.table} WHERE event_id=? FOR UPDATE`,[event.eventId]);
  if(existing.length) {
    if(!matches(existing[0],event))throw new Error('BACKFILL_EVENT_CONFLICT');
    if(existing[0].legacy_source==='tb_log' && String(existing[0].legacy_id_log)!==event.legacyId)throw new Error('BACKFILL_LEGACY_CONFLICT');
    return 'ALREADY_PRESENT';
  }
  const actor=await live(tx,'tb_usuario','id_usuario',event.actorId),subject=await live(tx,'tb_usuario','id_usuario',event.subjectId);
  const entity=await live(tx,cfg.entityTable,cfg.entityPk,event.entityId);
  const columns=[cfg.entityColumn,'id_usuario','acao','event_id','request_id','operation_id','evento','resultado','motivo','origem',
    'actor_id','actor_id_original','actor_profile','subject_id','subject_id_original','entidade_id_original','hotel_id_original',
    'ocorrido_em','legacy_source','legacy_id_log','metadados','diff'];
  const values=[entity,actor,['INSERT','UPDATE','DELETE'].includes(event.operation)?event.operation:null,event.eventId,event.requestId,event.operationId,
    event.event,event.result,event.reason,event.origin,actor,event.actorId,event.actorProfile,subject,event.subjectId,event.entityId,event.hotelId,
    event.occurredAt,'tb_log',event.legacyId,JSON.stringify(event.metadata),event.safeChanges===null?null:JSON.stringify(event.safeChanges)];
  await tx.execute(`INSERT INTO ${cfg.table} (${columns.join(',')}) VALUES (${values.map(()=>'?').join(',')})`,values);
  return 'IMPORTED';
}
module.exports={insert};
