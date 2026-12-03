'use strict';
const crypto=require('node:crypto');
const schemas=require('../validators/legacy-audit.schemas'),repo=require('../repositories/legacy-audit-query.repository');
const {ApiError}=require('../utils/errors'),domainService=require('./audit-query.service');
const catalog=require('../audit/catalog.json'),domains=require('../audit/domains');
const legacyRoutes=require('../audit/legacy-map').routes;
const fingerprint=require('../audit/cursor').fingerprint;
const knownActions=new Set([...catalog.events.map(e=>e.event),...legacyRoutes.map(route=>route.split('|')[1])]);
const knownEntities=new Set([...Object.keys(domains),...legacyRoutes.map(route=>route.split('|')[0])]);
const profiles=['ADMIN','CLIENTE','GUIA','GESTOR_HOSPEDAGEM','OPERADOR_SAC'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const mappingReasons={UNKNOWN_PRODUCER:'Produtor histórico não reconhecido',ENTITY_ID_UNRECOVERABLE:'Identificador da entidade não recuperável',
  LEGACY_BINDING_ID_UNRECOVERABLE:'Identificador do vínculo não recuperável',INVALID_ID_OR_RESULT:'Identidade ou resultado histórico inválido',
  TIMESTAMP_UNRECOVERABLE:'Data histórica não recuperável',INVALID_HISTORICAL_FACT:'Informação histórica incompatível',
  IMPORTED:'Histórico importado para o domínio',ALREADY_PRESENT:'Evento já presente no domínio'};
function authorize(user){if(user?.tipo_usuario!=='ADMIN')throw new ApiError(403,'ACESSO_NEGADO','Arquivo legado disponível apenas para ADMIN');}
function parse(schema,value){const parsed=schema.safeParse(value);if(!parsed.success)throw new ApiError(422,'DADOS_INVALIDOS','Filtros do arquivo legado inválidos');return parsed.data;}
function safeId(value){try{return require('./domain-audit.service').id(value);}catch{return null;}}
function date(value){try{return domainService.iso(value);}catch{return null;}}
function dto(row){
  const profile=row.actor_profile??row.perfil;
  return{id:'LEGADO:'+row.id_log,legacyId:safeId(row.id_log),source:'tb_log',occurredAt:date(row.data_hora),
    event:knownActions.has(row.acao)?row.acao:null,originalEntity:knownEntities.has(row.entidade)?row.entidade:null,
    operation:['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS','INSERT','UPDATE'].includes(row.operacao)?row.operacao:null,
    result:['SUCESSO','FALHA','NEGADO'].includes(row.resultado)?row.resultado:null,
    actor:{id:safeId(row.actor_id_original??row.id_usuario),profile:profiles.includes(profile)?profile:null},
    entityId:safeId(row.entidade_id_original??row.id_registro),
    origin:['API','WORKER','WEBHOOK','OPERADOR','MIGRACAO'].includes(row.origem)?row.origem:null,
    requestId:uuid.test(row.request_id)?row.request_id:null,operationId:uuid.test(row.operation_id)?row.operation_id:null,
    classification:['IMPORTADO','NAO_MAPEADO'].includes(row.classification)?row.classification:'PENDENTE',
    classificationReason:Object.hasOwn(mappingReasons,row.reason_code)?mappingReasons[row.reason_code]:'Classificação histórica não disponível',
    mappedEvent:Object.hasOwn(domains,row.domain)&&uuid.test(row.mapped_event_id)?{domain:row.domain,eventId:row.mapped_event_id}:null,
    privacyNotice:'Motivos e conteúdos livres antigos, IP e dados pessoais não são exibidos. O original permanece preservado no banco.'};
}
function invalidCursor(){throw new ApiError(422,'CURSOR_INVALIDO','Cursor inválido; refaça a consulta do arquivo legado');}
function sign(body){return crypto.createHmac('sha256',require('../config/env').JWT_SECRET).update('legacy-archive-cursor-v1\0'+body).digest();}
function encode(value){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+sign(body).toString('base64url');}
function decode(value){
  if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)||value.length>2048)invalidCursor();
  const [body,signature]=value.split('.'),actual=Buffer.from(signature,'base64url'),expected=sign(body);
  if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))invalidCursor();
  try{const parsed=schemas.cursor.safeParse(JSON.parse(Buffer.from(body,'base64url').toString('utf8')));if(parsed.success)return parsed.data;}catch{}
  invalidCursor();
}
async function list(user,query={}){
  authorize(user);const parsed=parse(schemas.query,query),cursor=parsed.cursor?decode(parsed.cursor):null;
  if(Boolean(parsed.from)!==Boolean(parsed.to))throw new ApiError(422,'PERIODO_INVALIDO','Informe as duas datas ou consulte todo o arquivo');
  const filters={id:parsed.id,userId:parsed.userId,result:parsed.result,classification:parsed.classification,
    from:parsed.from?domainService.iso(parsed.from):undefined,to:parsed.to?domainService.iso(parsed.to):undefined};
  if(filters.from&&(Date.parse(filters.from)>Date.parse(filters.to)||Date.parse(filters.to)-Date.parse(filters.from)>31*86400000))
    throw new ApiError(422,'PERIODO_INVALIDO','Selecione um intervalo UTC de até 31 dias ou consulte todo o arquivo');
  const boundary=await repo.boundary();if(!boundary)throw new ApiError(503,'AUDITORIA_INDISPONIVEL','Controle do arquivo legado indisponível');
  const highWatermark=String(boundary.highWatermark),hash=fingerprint(user,{...filters,archive:'tb_log',highWatermark});
  if(cursor&&(cursor.fingerprint!==hash||cursor.highWatermark!==highWatermark))invalidCursor();
  const sqlFilters={...filters,from:filters.from?.replace('T',' ').replace('Z',''),to:filters.to?.replace('T',' ').replace('Z','')};
  const rows=await repo.list(sqlFilters,highWatermark,cursor?.beforeId,parsed.limit+1),page=rows.slice(0,parsed.limit);
  const [total,filtered]=await Promise.all([repo.summary(highWatermark),repo.summary(highWatermark,sqlFilters)]);
  return{items:page.map(dto),nextCursor:rows.length>parsed.limit?encode({v:1,kind:'legacy-archive',highWatermark,
    beforeId:String(page.at(-1).id_log),fingerprint:hash}):null,filters,limit:parsed.limit,
    summary:{total:Number(total.total),classified:Number(total.classified),unmapped:Number(total.unmapped),pending:Number(total.pending),
      matching:Number(filtered.total),oldestAt:date(total.oldestAt),newestAt:date(total.newestAt),highWatermark,readonly:Boolean(Number(boundary.readonly))}};
}
async function detail(user,params){authorize(user);const {id}=parse(schemas.params,params),boundary=await repo.boundary();
  if(!boundary)throw new ApiError(503,'AUDITORIA_INDISPONIVEL','Controle do arquivo legado indisponível');
  const row=await repo.detail(id,String(boundary.highWatermark));if(!row)throw new ApiError(404,'NAO_ENCONTRADO','Registro legado não encontrado');return dto(row);
}
module.exports={list,detail,dto};
