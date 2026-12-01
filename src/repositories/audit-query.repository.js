'use strict';
const pool=require('../config/database'),domains=require('../audit/domains');
const {ApiError}=require('../utils/errors');
const columns='event_id,evento,resultado,motivo,origem,actor_id_original,actor_profile,subject_id_original,entidade_id_original,hotel_id_original,ocorrido_em,registrado_em,legacy_source,legacy_id_log,metadados,diff,operation_id,request_id';
const manager=user=>user.tipo_usuario==='GESTOR_HOSPEDAGEM';
function choices(user,domain) {
  const allowed=Object.values(domains).filter(cfg=>!manager(user)||cfg.managerRead);
  return domain?allowed.filter(cfg=>cfg.domain===domain):allowed;
}
function scoped(user,conditions,values) {
  if(manager(user)){
    conditions.push('EXISTS (SELECT 1 FROM tb_admin_hotel scope WHERE scope.id_hotel=l.hotel_id_original AND scope.id_usuario=? AND scope.ativo=1)');values.push(String(user.id_usuario));
  }
}
async function query(sql,values) {
  try{return(await pool.query({sql,values,timeout:3000}))[0];}
  catch(error){if(['ER_QUERY_TIMEOUT','ER_QUERY_INTERRUPTED','PROTOCOL_SEQUENCE_TIMEOUT'].includes(error.code))throw new ApiError(504,'CONSULTA_EXPIRADA','A consulta excedeu o limite; reduza o período ou use mais filtros');throw error;}
}
function projection(cfg){return `'${cfg.domain}' AS domain,`+columns.split(',').map(column=>'l.'+column).join(',');}
async function list(user,filters,cursor,limit) {
  const branches=[],values=[];
  for(const cfg of choices(user,filters.domain)) {
    // Sem filtro seletivo, particiona pelos quatro valores do índice resultado/data.
    // Cada partição retorna no máximo limit+1, incluindo resultado histórico NULL.
    const selective=filters.entityId||filters.event||filters.userId||filters.requestId||filters.hotelId;
    const results=filters.result?[filters.result]:selective?[undefined]:['SUCESSO','FALHA','NEGADO',null];
    for(const result of results){
      const where=['l.ocorrido_em>=?','l.ocorrido_em<=?'],params=[filters.from,filters.to];
      if(result===null)where.push('l.resultado IS NULL');else if(result!==undefined){where.push('l.resultado=?');params.push(result);}
      for(const [key,column]of Object.entries({entityId:'entidade_id_original',event:'evento',userId:'actor_id_original',requestId:'request_id',hotelId:'hotel_id_original'}))
        if(filters[key]!==undefined){where.push('l.'+column+'=?');params.push(filters[key]);}
      scoped(user,where,params);
      if(cursor){where.push(`(l.ocorrido_em<? OR (l.ocorrido_em=? AND ('${cfg.domain}'<? OR ('${cfg.domain}'=? AND l.event_id<?))))`);
        params.push(cursor.time,cursor.time,cursor.domain,cursor.domain,cursor.eventId);}
      const index=!selective&&!manager(user)?` FORCE INDEX (ix_la_${cfg.short}_result)`:'';
      branches.push(`(SELECT ${projection(cfg)} FROM ${cfg.table} l${index} WHERE ${where.join(' AND ')} ORDER BY l.ocorrido_em DESC,l.event_id DESC LIMIT ?)`);
      values.push(...params,limit);
    }
  }
  if(!branches.length)return [];
  values.push(limit);
  return query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ * FROM (${branches.join(' UNION ALL ')}) logs ORDER BY ocorrido_em DESC,domain DESC,event_id DESC LIMIT ?`,values);
}
async function detail(user,domain,eventId) {
  const cfg=choices(user,domain)[0];if(!cfg)return null;
  const where=['l.event_id=?'],values=[eventId];scoped(user,where,values);
  return(await query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${projection(cfg)} FROM ${cfg.table} l WHERE ${where.join(' AND ')} LIMIT 1`,values))[0]||null;
}
async function correlation(user,row) {
  if(!row.request_id&&!row.operation_id)return [];
  const branches=[],values=[];
  for(const cfg of choices(user)){
    const alternatives=[],params=[];
    if(row.request_id){alternatives.push('l.request_id=?');params.push(row.request_id);}
    if(row.operation_id){alternatives.push('l.operation_id=?');params.push(row.operation_id);}
    const where=['('+alternatives.join(' OR ')+')'];scoped(user,where,params);
    branches.push(`(SELECT ${projection(cfg)} FROM ${cfg.table} l WHERE ${where.join(' AND ')} ORDER BY l.ocorrido_em DESC,l.event_id DESC LIMIT 31)`);values.push(...params);
  }
  return query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ * FROM (${branches.join(' UNION ALL ')}) logs ORDER BY ocorrido_em DESC,domain DESC,event_id DESC LIMIT 31`,values);
}
async function entity(domain,id) {
  const cfg=Object.hasOwn(domains,domain)?domains[domain]:null;if(!cfg||!id)return null;
  const status=['HOTEL','QUARTO','GUIA'].includes(domain)?',status':'';
  const extra=domain==='QUARTO'?',id_hotel':domain==='GUIA'?',status_aprovacao':'';
  return(await query(`SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${cfg.entityPk} AS id${status}${extra} FROM ${cfg.entityTable} WHERE ${cfg.entityPk}=? LIMIT 1`,[id]))[0]||null;
}
module.exports={list,detail,correlation,entity};
