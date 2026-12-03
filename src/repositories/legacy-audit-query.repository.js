'use strict';
const pool=require('../config/database');
const {ApiError}=require('../utils/errors');
async function query(sql,values=[]) {
  try{return(await pool.query({sql,values,timeout:3000}))[0];}
  catch(error){if(['ER_QUERY_TIMEOUT','ER_QUERY_INTERRUPTED','PROTOCOL_SEQUENCE_TIMEOUT'].includes(error.code))
    throw new ApiError(504,'CONSULTA_EXPIRADA','A consulta excedeu o limite; reduza o período ou use mais filtros');throw error;}
}
const projection=`l.id_log,l.data_hora,l.ocorrido_em,l.perfil,l.id_usuario,l.actor_id_original,l.actor_profile,
  l.acao,l.operacao,l.entidade,l.id_registro,l.entidade_id_original,l.resultado,l.origem,
  l.request_id,l.operation_id,r.status AS classification,r.reason_code,r.domain,r.event_id AS mapped_event_id`;
const source='tb_log l LEFT JOIN tb_audit_backfill_result r ON r.legacy_id_log=l.id_log';
async function boundary(){
  return(await query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */
    COALESCE(c.cutover_max_id,(SELECT COALESCE(MAX(id_log),0) FROM tb_log)) AS highWatermark,
    c.legacy_readonly AS readonly FROM tb_audit_control c WHERE c.id=1`))[0];
}
function where(filters,highWatermark){
  const clauses=['l.id_log<=?'],values=[highWatermark];
  for(const [key,column]of Object.entries({id:'l.id_log',userId:'COALESCE(l.actor_id_original,l.id_usuario)',result:'l.resultado'}))
    if(filters[key]!==undefined){clauses.push(column+'=?');values.push(filters[key]);}
  if(filters.from){clauses.push('l.data_hora>=?','l.data_hora<=?');values.push(filters.from,filters.to);}
  if(filters.classification==='PENDENTE')clauses.push('r.status IS NULL');
  else if(filters.classification){clauses.push('r.status=?');values.push(filters.classification);}
  return{clauses,values};
}
async function summary(highWatermark,filters={}){
  const {clauses,values}=where(filters,highWatermark);
  return(await query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ COUNT(*) AS total,
    COALESCE(SUM(r.status='IMPORTADO'),0) AS classified,COALESCE(SUM(r.status='NAO_MAPEADO'),0) AS unmapped,
    COALESCE(SUM(r.status IS NULL),0) AS pending,MIN(l.data_hora) AS oldestAt,MAX(l.data_hora) AS newestAt
    FROM ${source} WHERE ${clauses.join(' AND ')}`,values))[0];
}
async function list(filters,highWatermark,beforeId,limit){
  const {clauses,values}=where(filters,highWatermark);
  if(beforeId){clauses.push('l.id_log<?');values.push(beforeId);}
  values.push(limit);
  return query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${projection} FROM ${source}
    WHERE ${clauses.join(' AND ')} ORDER BY l.id_log DESC LIMIT ?`,values);
}
async function detail(id,highWatermark){
  return(await query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${projection} FROM ${source}
    WHERE l.id_log=? AND l.id_log<=? LIMIT 1`,[id,highWatermark]))[0]||null;
}
module.exports={boundary,summary,list,detail};
