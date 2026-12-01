'use strict';
const { randomUUID } = require('node:crypto');
const catalog = require('../audit/catalog.json');
const context = require('../audit/context');
const repository = require('../repositories/domain-audit.repository');
const { ApiError } = require('../utils/errors');
const reasons = require('../utils/audit-reason').codes;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const profiles = ['ADMIN','CLIENTE','GUIA','GESTOR_HOSPEDAGEM','OPERADOR_SAC'];
const enums = {
  status:['ATIVO','INATIVO','BLOQUEADO','DISPONIVEL','INDISPONIVEL','MANUTENCAO','ABERTA','EM_ANALISE','PROCEDENTE','IMPROCEDENTE','ENCERRADA','ATIVA','CUMPRIDA','REVOGADA','ABERTO','EM_ATENDIMENTO','AGUARDANDO_CLIENTE','ESCALONADO','RESOLVIDO','ENCERRADO'],
  categoria:['HOTEL','POUSADA','RESORT','APART_HOTEL','HOSTEL','OUTRO'],
  tipo_usuario:profiles, status_aprovacao:['PENDENTE','APROVADO','REPROVADO'], tipo_guia:['INTERNO','EXTERNO'],
  tipo_alvo:['CLIENTE','HOTEL','GUIA'],tipo:['ADVERTENCIA','SUSPENSAO_TEMPORARIA','BLOQUEIO'],
  provedor:['MERCADO_PAGO'],metodo:['CARTAO_CREDITO','CARTAO_DEBITO','PIX','BOLETO']
};
function invalid() { throw new ApiError(422,'AUDIT_CONTRACT_INVALID','Contrato de auditoria invalido'); }
function id(value) {
  if (value === undefined || value === null) return null;
  const s=String(value);
  if (!/^[1-9]\d{0,19}$/.test(s) || BigInt(s)>18446744073709551615n) invalid();
  return s;
}
function identifier(value) { if (!uuid.test(value)) invalid(); return value.toLowerCase(); }
function allowedValue(field, value) {
  if (value === null) return null;
  if (enums[field]) { if(!enums[field].includes(value)) invalid(); return value; }
  if (field.startsWith('id_')) return id(value);
  if (field === 'checkin' || field === 'checkout') {
    if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) invalid();
    return value;
  }
  if (field === 'ativo' && typeof value === 'boolean') return value;
  if (!['number','string'].includes(typeof value) || !/^\d{1,10}(\.\d{1,4})?$/.test(String(value)) || !Number.isFinite(Number(value))) invalid();
  return Number(value);
}
function sanitizeChanges(domain, input = {}) {
  const policy=catalog.domains[domain]; if(!policy || !input || typeof input!=='object' || Array.isArray(input)) invalid();
  const safe={};
  for (const field of [...policy.valueFields,...policy.changedOnlyFields].sort()) {
    if(!Object.hasOwn(input,field)) continue;
    if(policy.changedOnlyFields.includes(field)) { safe[field]={changed:true}; continue; }
    const change=input[field];
    if(!change || typeof change!=='object' || Array.isArray(change)) invalid();
    const entry={};
    for(const key of ['before','after']) if(Object.hasOwn(change,key)) entry[key]=allowedValue(field,change[key]);
    if(Object.keys(entry).length) safe[field]=entry;
  }
  return safe;
}
function normalize(input) {
  const spec=catalog.events.find(e=>e.event===input.event);
  if(!spec || (input.domain && spec.domain!==input.domain) || (input.operation && spec.operation!==input.operation)) invalid();
  const ctx=context.get();
  const result=input.result || 'SUCESSO';
  if(!['SUCESSO','FALHA','NEGADO'].includes(result)) invalid();
  const origin=input.origin || ctx.origin || 'API'; if(!['API','WORKER','WEBHOOK','OPERADOR','MIGRACAO'].includes(origin)) invalid();
  const actorProfile=input.actorProfile ?? ctx.actor?.tipo_usuario ?? null;
  if(actorProfile!==null && !profiles.includes(actorProfile)) invalid();
  const reasonCode=Object.hasOwn(reasons,input.reason)?input.reason:(result==='SUCESSO'?'OPERACAO_CONCLUIDA':'REQUISICAO_RECUSADA');
  const occurredAt=input.occurredAt || new Date().toISOString();
  if(typeof occurredAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(occurredAt) || !Number.isFinite(Date.parse(occurredAt))) invalid();
  const metadata={reason_code:reasonCode};
  if(['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD'].includes(ctx.method)) metadata.method=ctx.method;
  // routeTemplate só é preenchida com a rota Express registrada no servidor.
  if(ctx.routeTemplate) metadata.route_template=ctx.routeTemplate;
  if(Number.isInteger(input.httpStatus) && input.httpStatus>=100 && input.httpStatus<=599) metadata.http_status=input.httpStatus;
  return {eventId:identifier(input.eventId || randomUUID()),domain:spec.domain,event:spec.event,operation:spec.operation,
    entityId:id(input.entityId),actorId:id(input.actorId ?? ctx.actor?.id_usuario),actorProfile,
    subjectId:id(input.subjectId),hotelId:id(input.hotelId),result,reason:reasons[reasonCode],
    requestId:identifier(input.requestId || ctx.requestId || randomUUID()),operationId:identifier(input.operationId || ctx.operationId || randomUUID()),
    occurredAt:occurredAt.replace('T',' ').replace('Z',''),origin,safeChanges:sanitizeChanges(spec.domain,input.safeChanges),metadata};
}
async function record(input, tx) {
  const event=normalize(input);
  try { return await repository.insert(event,tx); }
  catch(error) {
    require('../utils/logger').error('audit_database_failed',{event_id:event.eventId,request_id:event.requestId});
    throw error;
  }
}
async function independent(input) { return require('../audit/transaction').run(tx=>record(input,tx)); }
module.exports={record,independent,normalize,sanitizeChanges,id};
