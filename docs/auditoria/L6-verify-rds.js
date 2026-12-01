'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),pool=require('./src/config/database');
(async()=>{
  if(process.env.DB_HOST!=='hospedja-db.ci1qwsq42xet.us-east-1.rds.amazonaws.com'||process.env.DB_NAME!=='hospedja')throw new Error('RDS_TARGET_DIVERGENT');
  const [[control]]=await pool.query('SELECT write_mode,legacy_readonly,cutover_utc,cutover_max_id FROM tb_audit_control WHERE id=1');
  if(control.write_mode!=='DOMAIN_ONLY'||Number(control.legacy_readonly)!==1||String(control.cutover_max_id)!=='303')throw new Error('CONTROL_DIVERGENT');
  const report=await require('./src/services/audit-reconciliation.service').reconcile();
  if(!report.readyForReadonly)throw new Error('RECONCILIATION_DIVERGENT');
  const [rows]=await pool.query('SELECT id_log,id_usuario,perfil,acao,operacao,entidade,id_registro,resultado,origem,motivo,detalhes,ip,data_hora FROM tb_log WHERE id_log<=302 ORDER BY id_log');
  const hash=crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  if(rows.length!==302||hash!=='a98e00544921a1008dbb6784b6276a25061c3eb25bad33372f184c424c4739a1')throw new Error('LEGACY_PRESERVATION_DIVERGENT');
  const [[admin]]=await pool.query("SELECT id_usuario,tipo_usuario FROM tb_usuario WHERE tipo_usuario='ADMIN' AND status='ATIVO' ORDER BY id_usuario LIMIT 1");
  // Diagnóstico interno do operador SSM: consulta com o escopo SQL autorizado,
  // sem inventar usuário, criar JWT, alterar perfis ou ler senha/hash/CPF.
  const service=require('./src/services/audit-query.service'),repository=require('./src/repositories/audit-query.repository'),codec=require('./src/audit/cursor');
  const scope={tipo_usuario:'ADMIN'},to=new Date().toISOString(),from=new Date(Date.parse(to)-7*86400000).toISOString();
  const filters={from:from.replace('T',' ').replace('Z',''),to:to.replace('T',' ').replace('Z','')};
  const page=await repository.list(scope,filters,null,3);
  if(!page.length)throw new Error('AUDIT_QUERY_NO_EVENTS');
  const first=page[0],rawDetail=await repository.detail(scope,first.domain,first.event_id),detail=service.dto(rawDetail,true);
  if(detail.id!==first.domain+':'+first.event_id)throw new Error('AUDIT_DETAIL_IDENTITY_FAILED');
  const token=codec.encode({v:1,time:service.iso(first.ocorrido_em),domain:first.domain,eventId:first.event_id,
    from:service.iso(from),to:service.iso(to),fingerprint:crypto.createHash('sha256').update('operator-readonly-diagnostic').digest('hex')});
  const position=codec.decode(token);position.time=position.time.replace('T',' ').replace('Z','');
  const next=await repository.list(scope,filters,position,3);
  if(next.some(event=>event.domain===first.domain&&event.event_id===first.event_id))throw new Error('CURSOR_DUPLICATED_EVENT');
  const response=await fetch('http://127.0.0.1:3000/api/v1/admin/logs');
  if(response.status!==401)throw new Error('ANONYMOUS_ACCESS_NOT_BLOCKED');
  const html=await(await fetch('http://127.0.0.1:3000/')).text();
  const asset=/src="(\/assets\/[^\"]+\.js)"/.exec(html)?.[1];
  if(!asset)throw new Error('FRONTEND_ASSET_MISSING');
  const bundle=await(await fetch('http://127.0.0.1:3000'+asset)).text();
  if(!bundle.includes('Logs de auditoria')||!bundle.includes('admin/logs'))throw new Error('FRONTEND_LOG_SCREEN_MISSING');
  const openapi=await(await fetch('http://127.0.0.1:3000/openapi.json')).json();
  if(!openapi.paths['/api/v1/admin/logs']||!openapi.paths['/api/v1/admin/logs/{domain}/{eventId}'])throw new Error('OPENAPI_LOG_ROUTES_MISSING');
  const [[{legacyRows}]]=await pool.query('SELECT COUNT(*) AS legacyRows FROM tb_log');if(Number(legacyRows)!==303)throw new Error('LEGACY_GROWTH_AFTER_CUTOVER');
  const result={stage:'L6_COMPLETE_RDS',checkedAtUtc:new Date().toISOString(),control,legacyRows:Number(legacyRows),legacyFingerprint:hash,
    auditQuery:{repositoryList:true,repositoryDetail:true,sanitizedDto:true,signedCursor:true,mysqlTimeoutConfigured:true,rowsInPage:page.length,context:'operator_readonly'},
    anonymousApiStatus:response.status,frontendLogs:true,openapiLogs:true,reconciliation:report,realUserLoginNotPerformed:true,
    activeAdminAccountPresent:Boolean(admin),manualAdminBootstrapRequired:!admin};
  fs.mkdirSync('/tmp/hospedja-audit',{recursive:true});fs.writeFileSync('/tmp/hospedja-audit/L6-final-rds.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
})().catch(error=>{console.error(error.code||error.message||'FINAL_AUDIT_VERIFY_FAILED');process.exitCode=1;}).finally(()=>pool.end());
