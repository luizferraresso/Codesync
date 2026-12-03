'use strict';
const schemas=require('../validators/audit.schemas'),catalog=require('../audit/catalog.json'),domains=require('../audit/domains');
const repository=require('../repositories/audit-query.repository'),cursorCodec=require('../audit/cursor');
const audit=require('./domain-audit.service'),{ApiError}=require('../utils/errors');
const reasons=require('../utils/audit-reason').codes;
const DAY=86400000,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const roles=['ADMIN','GESTOR_HOSPEDAGEM'];
function authorize(user,domain){
  if(!user||!roles.includes(user.tipo_usuario)||domain&&user.tipo_usuario!=='ADMIN'&&!domains[domain]?.managerRead)
    throw new ApiError(403,'ACESSO_NEGADO','Sem permissão para consultar este domínio');
}
function parse(schema,value){const result=schema.safeParse(value);if(!result.success)throw new ApiError(422,'DADOS_INVALIDOS','Filtros de auditoria inválidos');return result.data;}
function iso(value){
  if(typeof value!=='string')return null;
  const sql=value.includes('T')?audit.utcTimestamp(value):audit.utcTimestamp(value.replace(' ','T')+'Z');
  const [date,fraction='']=sql.split('.');return date.replace(' ','T')+'.'+fraction.padEnd(6,'0')+'Z';
}
const sqlDate=value=>value.replace('T',' ').replace('Z','');
function resolve(user,query){
  const parsed=parse(schemas.query,query);authorize(user,parsed.domain);
  const cursor=parsed.cursor?cursorCodec.decode(parsed.cursor):null;
  const to=iso(parsed.to||cursor?.to||new Date().toISOString());
  const from=iso(parsed.from||cursor?.from||new Date(Date.parse(to)-7*DAY).toISOString());
  if(Date.parse(from)>Date.parse(to)||Date.parse(to)-Date.parse(from)>31*DAY)throw new ApiError(422,'PERIODO_INVALIDO','Informe um período UTC de até 31 dias');
  const filters={domain:parsed.domain,entityId:parsed.entityId,event:parsed.event,result:parsed.result,userId:parsed.userId,hotelId:parsed.hotelId,
    requestId:parsed.requestId,from,to};
  if(filters.event&&filters.domain&&filters.event!=='LEGADO_PENDENTE'&&!catalog.events.some(event=>event.event===filters.event&&event.domain===filters.domain))
    throw new ApiError(422,'DADOS_INVALIDOS','Evento incompatível com o domínio');
  const fingerprint=cursorCodec.fingerprint(user,filters);
  if(cursor&&cursor.fingerprint!==fingerprint)throw new ApiError(422,'CURSOR_INVALIDO','Cursor pertence a outros filtros ou usuário');
  return {filters,fingerprint,limit:parsed.limit,cursor:cursor?{...cursor,time:sqlDate(cursor.time)}:null};
}
function dto(row,detail=false){
  const spec=catalog.events.find(event=>event.domain===row.domain&&event.event===row.evento);
  const source=['tb_log',...Object.values(domains).map(domain=>domain.table)].includes(row.legacy_source)?row.legacy_source:null;
  const safeId=value=>{try{return audit.id(value);}catch{return null;}};
  const entry={id:row.domain+':'+row.event_id,domain:row.domain,eventId:row.event_id,event:spec?.event||'LEGADO_PENDENTE',
    result:['SUCESSO','FALHA','NEGADO'].includes(row.resultado)?row.resultado:null,reason:Object.values(reasons).includes(row.motivo)?row.motivo:null,
    origin:['API','WORKER','WEBHOOK','OPERADOR','MIGRACAO'].includes(row.origem)?row.origem:null,
    actor:{id:safeId(row.actor_id_original),profile:['ADMIN','CLIENTE','GUIA','GESTOR_HOSPEDAGEM','OPERADOR_SAC'].includes(row.actor_profile)?row.actor_profile:null},
    entityId:safeId(row.entidade_id_original),hotelId:safeId(row.hotel_id_original),subjectId:safeId(row.subject_id_original),
    occurredAt:row.ocorrido_em?iso(row.ocorrido_em):null,recordedAt:row.registrado_em?iso(row.registrado_em):null,
    requestId:uuid.test(row.request_id)?row.request_id:null,operationId:uuid.test(row.operation_id)?row.operation_id:null,
    legacy:source?{source,id:safeId(row.legacy_id_log)}:null};
  if(detail){
    entry.safeChanges=null;entry.metadata={};
    if(row.diff!==null&&row.diff!==undefined){try{entry.safeChanges=audit.sanitizeChanges(row.domain,typeof row.diff==='string'?JSON.parse(row.diff):row.diff);}catch{entry.metadata.changesOmitted=true;}}
    let metadata;try{metadata=typeof row.metadados==='string'?JSON.parse(row.metadados):row.metadados;}catch{metadata=null;}
    if(metadata&&typeof metadata==='object'){
      if(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(metadata.method))entry.metadata.method=metadata.method;
      if(catalog.routes.some(route=>route.url===metadata.route_template))entry.metadata.routeTemplate=metadata.route_template;
      if(Number.isInteger(metadata.http_status)&&metadata.http_status>=100&&metadata.http_status<=599)entry.metadata.httpStatus=metadata.http_status;
      if(Object.hasOwn(reasons,metadata.reason_code)||['LEGACY_IMPORTED','DUAL_COPY'].includes(metadata.reason_code))entry.metadata.reasonCode=metadata.reason_code;
      const ref=metadata.reservation_context;
      if(ref&&typeof ref.id==='string'&&typeof ref.reservationId==='string'&&/^[1-9]\d{0,19}$/.test(ref.id)&&/^[1-9]\d{0,19}$/.test(ref.reservationId)&&Number.isSafeInteger(ref.version)&&ref.version>0)
        entry.metadata.reservationContext={id:ref.id,version:ref.version,reservationId:ref.reservationId};
    }
  }
  return entry;
}
async function list(user,query={}){
  authorize(user);const options=resolve(user,query);
  const rows=await repository.list(user,{...options.filters,from:sqlDate(options.filters.from),to:sqlDate(options.filters.to)},options.cursor,options.limit+1);
  const page=rows.slice(0,options.limit),last=page.at(-1);
  const nextCursor=rows.length>options.limit&&last?cursorCodec.encode({v:1,time:iso(last.ocorrido_em),domain:last.domain,eventId:last.event_id,
    from:options.filters.from,to:options.filters.to,fingerprint:options.fingerprint}):null;
  return {items:page.map(row=>dto(row)),nextCursor,filters:options.filters,limit:options.limit};
}
async function detail(user,params){
  authorize(user);const {domain,eventId}=parse(schemas.params,params);authorize(user,domain);
  const row=await repository.detail(user,domain,eventId);if(!row)throw new ApiError(404,'NAO_ENCONTRADO','Evento não encontrado');
  const entry=dto(row,true),related=await repository.correlation(user,{request_id:entry.requestId,operation_id:entry.operationId});
  const entity=await repository.entity(domain,entry.entityId);
  let href=null,state=entry.entityId?(entity?'ATIVO':'EXCLUIDO'):'DESCONHECIDO';
  if(entity){
    if(domain==='HOTEL'){if(entity.status==='ATIVO')href='/app/hotel/'+entity.id;else state='INATIVO';}
    if(domain==='GUIA'){if(entity.status==='ATIVO'&&entity.status_aprovacao==='APROVADO')href='/app/guide/'+entity.id;else state='INATIVO';}
    if(domain==='QUARTO'){
      const hotel=await repository.entity('HOTEL',String(entity.id_hotel));
      if(entity.status==='DISPONIVEL'&&hotel?.status==='ATIVO')href='/app/hotel/'+entity.id_hotel+'/room/'+entity.id;else state='INATIVO';
    }
  }
  // A conversa atual nao faz parte do snapshot historico de auditoria.
  if(user.tipo_usuario==='ADMIN'&&domain==='MENSAGEM'&&entry.result==='SUCESSO'&&
    entry.event!=='LEGADO_PENDENTE'&&!entry.legacy&&entry.entityId&&entity){
    entry.conversation=await repository.conversation(user,entry.entityId);
  }
  if(user.tipo_usuario==='ADMIN'&&['RESERVA','PAGAMENTO'].includes(domain)&&entry.entityId){
    const contextRepository=require('../repositories/reservation-context.repository');
    const reservationId=await contextRepository.reservationId(domain,entry.entityId);
    const reservation=reservationId&&await require('../repositories/reservation.repository').find(reservationId);
    if(reservation){
      const ref=entry.metadata.reservationContext;
      if(ref&&ref.reservationId!==reservationId)throw new ApiError(422,'CONTEXTO_INVALIDO','Contexto nao corresponde a reserva do evento');
      entry.reservationContext=await require('./reservation-context.service').read(reservationId,reservation.status_codigo,ref||null);
      href='/app/reservations/'+reservationId;
      entry.statusLabels=await repository.statusLabels(domain);
    }
  }
  return {...entry,entity:{id:entry.entityId,state,href},correlation:{items:related.slice(0,30).map(row=>dto(row)),truncated:related.length>30}};
}
module.exports={list,detail,resolve,dto,iso};
