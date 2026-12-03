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
  decisao_estorno:['SOLICITADA','APROVADA','RECUSADA'],
  execucao_estorno:['PENDENTE','PROCESSANDO','RESULTADO_DESCONHECIDO','CONFIRMADA','FALHA','CONCILIACAO_NECESSARIA'],
  status:['ATIVO','INATIVO','BLOQUEADO','DISPONIVEL','INDISPONIVEL','MANUTENCAO','ABERTA','EM_ANALISE','PROCEDENTE','IMPROCEDENTE','ENCERRADA','ATIVA','CUMPRIDA','REVOGADA','ABERTO','EM_ATENDIMENTO','AGUARDANDO_CLIENTE','ESCALONADO','RESOLVIDO','ENCERRADO'],
  categoria:['HOTEL','POUSADA','RESORT','APART_HOTEL','HOSTEL','OUTRO'],
  tipo_usuario:profiles, status_aprovacao:['PENDENTE','APROVADO','REPROVADO'], tipo_guia:['INTERNO','EXTERNO'],
  estado_publicacao:['RASCUNHO','ENVIADA','APROVADA','REPROVADA'],
  tipo_alvo:['CLIENTE','HOTEL','GUIA'],tipo:['ADVERTENCIA','SUSPENSAO_TEMPORARIA','BLOQUEIO'],
  provedor:['MERCADO_PAGO'],metodo:['CARTAO_CREDITO','CARTAO_DEBITO','PIX','BOLETO']
};
function invalid() { throw new ApiError(422,'AUDIT_CONTRACT_INVALID','Contrato de auditoria invalido'); }
function id(value) {
  if (value === undefined || value === null) return null;
  if (typeof value==='number' && !Number.isSafeInteger(value)) invalid();
  const s=String(value);
  if (!/^[1-9]\d{0,19}$/.test(s) || BigInt(s)>18446744073709551615n) invalid();
  return s;
}
function identifier(value) { if (!uuid.test(value)) invalid(); return value.toLowerCase(); }
function utcTimestamp(value) {
  if(typeof value!=='string' || !/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(value)) invalid();
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0,19)!==value.slice(0,19)) invalid();
  return value.replace('T',' ').replace('Z','');
}
function allowedValue(field, value) {
  if (value === null) return null;
  if (enums[field]) { if(!enums[field].includes(value)) invalid(); return value; }
  if (field.startsWith('id_')) return id(value);
  if (field==='data_fim_suspensao') return utcTimestamp(String(value).replace(' ','T').replace(/Z$/,'')+'Z');
  if (field === 'checkin' || field === 'checkout') {
    if(typeof value!=='string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) invalid();
    utcTimestamp(value+'T00:00:00Z');
    return value;
  }
  if (field === 'ativo' && typeof value === 'boolean') return value;
  if (!['number','string'].includes(typeof value) || !/^\d{1,10}(\.\d{1,4})?$/.test(String(value)) || !Number.isFinite(Number(value))) invalid();
  return Number(value);
}
function sanitizeChanges(domain, input = {}) {
  const policy=Object.hasOwn(catalog.domains,domain)?catalog.domains[domain]:null;
  if(!policy || !input || typeof input!=='object' || Array.isArray(input)) invalid();
  const safe={};
  for (const field of [...policy.valueFields,...policy.changedOnlyFields,...(policy.eventFields||[])].sort()) {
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
  if(!input || typeof input!=='object' || Array.isArray(input)) invalid();
  const spec=catalog.events.find(e=>e.event===input.event);
  if(!spec || (input.domain && spec.domain!==input.domain) || (input.operation && spec.operation!==input.operation)) invalid();
  const ctx=context.get();
  const result=input.result || 'SUCESSO';
  if(!['SUCESSO','FALHA','NEGADO'].includes(result)) invalid();
  const origin=input.origin || ctx.origin || 'API'; if(!['API','WORKER','WEBHOOK','OPERADOR','MIGRACAO'].includes(origin)) invalid();
  const actorProfile=Object.hasOwn(input,'actorProfile')?input.actorProfile:ctx.actor?.tipo_usuario ?? null;
  if(actorProfile!==null && !profiles.includes(actorProfile)) invalid();
  const reasonCode=Object.hasOwn(reasons,input.reason)?input.reason:(result==='SUCESSO'?'OPERACAO_CONCLUIDA':'REQUISICAO_RECUSADA');
  const occurredAt=input.occurredAt || new Date().toISOString();
  const metadata={reason_code:reasonCode};
  if(['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD'].includes(ctx.method)) metadata.method=ctx.method;
  // routeTemplate só é preenchida com a rota Express registrada no servidor.
  if(ctx.routeTemplate) metadata.route_template=ctx.routeTemplate;
  if(Number.isInteger(input.httpStatus) && input.httpStatus>=100 && input.httpStatus<=599) metadata.http_status=input.httpStatus;
  return {eventId:identifier(input.eventId || randomUUID()),domain:spec.domain,event:spec.event,operation:spec.operation,
    entityId:id(input.entityId),actorId:id(Object.hasOwn(input,'actorId')?input.actorId:ctx.actor?.id_usuario),actorProfile,
    subjectId:id(input.subjectId),hotelId:id(input.hotelId),result,reason:reasons[reasonCode],
    requestId:identifier(input.requestId || ctx.requestId || randomUUID()),operationId:identifier(input.operationId || ctx.operationId || randomUUID()),
    occurredAt:utcTimestamp(occurredAt),origin,safeChanges:sanitizeChanges(spec.domain,input.safeChanges),metadata};
}
async function record(input, tx) {
  const event=normalize(input);
  await require('./reservation-context.service').enrich(event,tx);
  if(event.result==='SUCESSO' && event.domain!=='SEGURANCA' && !event.entityId) invalid();
  try { return await repository.insert(event,tx); }
  catch(error) {
    require('../utils/logger').error('audit_database_failed',{event_id:event.eventId,request_id:event.requestId});
    throw error;
  }
}
async function independent(input) {
  if(context.transactions.getStore()) throw new Error('Falha independente deve aguardar o rollback da transacao externa');
  return require('../audit/transaction').run(tx=>record(input,tx));
}
module.exports={record,independent,normalize,sanitizeChanges,id,utcTimestamp};
