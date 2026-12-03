'use strict';
const context = require('./context');
const transaction = require('./transaction');
const audit = require('../services/domain-audit.service');
const domains = require('./domains');
const catalog = require('./catalog.json');
const { ApiError } = require('../utils/errors');
async function snapshot(eventName, entityId, tx, lock = false) {
  const spec=catalog.events.find(e=>e.event===eventName);
  if(!spec) throw new Error('Evento interno desconhecido');
  if(entityId === undefined || entityId === null) return null;
  const cfg=domains[spec.domain],policy=catalog.domains[spec.domain];
  const columns=[...new Set([cfg.entityPk,...policy.valueFields,...policy.changedOnlyFields])];
  const [rows]=await tx.execute(`SELECT ${columns.join(',')} FROM ${cfg.entityTable} WHERE ${cfg.entityPk}=?${lock?' FOR UPDATE':''}`, [audit.id(entityId)]);
  return rows[0] || null;
}
function changes(domain, before, after) {
  const policy=catalog.domains[domain], diff={};
  for(const field of [...policy.valueFields,...policy.changedOnlyFields]) {
    if(Object.is(before?.[field],after?.[field])) continue;
    if(policy.changedOnlyFields.includes(field)) diff[field]={changed:true};
    else {
      diff[field]={};
      if(before && before[field]!==undefined) diff[field].before=before[field];
      if(after && after[field]!==undefined) diff[field].after=after[field];
    }
  }
  return diff;
}
function wrap(fn, descriptor) {
  return async function auditedMutation(...args) {
    const execute = async () => {
      const spec=typeof descriptor==='function'?descriptor(...args):descriptor;
      const eventSpec=catalog.events.find(e=>e.event===spec.event);
      if(!eventSpec) throw new Error('Evento interno desconhecido');
      if(spec.actor) context.setActor(spec.actor);
      let originalId=spec.beforeId ?? null;
      try {
        return await transaction.run(async tx=>{
          if(spec.resolveBefore) originalId=await spec.resolveBefore(tx);
          const before=await snapshot(spec.event,originalId,tx,true);
          const value=await fn(...args);
          if(spec.actorFrom) context.setActor(spec.actorFrom(value));
          const entityId=spec.identify?await spec.identify(value,tx):originalId;
          if(!entityId) throw new ApiError(500,'AUDIT_CONTRACT_INVALID','Identidade de auditoria ausente');
          originalId=entityId;
          const after=await snapshot(spec.event,entityId,tx);
          await audit.record({event:spec.event,entityId,
            subjectId:spec.subjectId ?? (eventSpec.domain==='USUARIO'?entityId:null),
            hotelId:['HOTEL','QUARTO','GESTOR'].includes(eventSpec.domain)?(eventSpec.domain==='HOTEL'?entityId:after?.id_hotel ?? before?.id_hotel):null,
            safeChanges:changes(eventSpec.domain,before,after)},tx);
          if(spec.additional) await spec.additional(value,tx);
          return value;
        });
      } catch(error) {
        // A transação foi revertida e a conexão liberada antes da gravação da falha.
        try {
          await audit.independent({event:spec.event,entityId:originalId,
            result:[401,403].includes(error.status)?'NEGADO':'FALHA',reason:error.auditCode || error.code || 'ERRO_INTERNO'});
          context.failed.add(error);
        } catch {
          const unavailable=new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponivel; tente novamente mais tarde');
          context.failed.add(unavailable);
          throw unavailable;
        }
        throw error;
      }
    };
    return context.get().operationId?execute():context.run({},execute);
  };
}
module.exports={wrap,snapshot,changes};
