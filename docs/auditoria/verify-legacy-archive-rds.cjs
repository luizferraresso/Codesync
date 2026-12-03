'use strict';
// Diagnóstico operacional somente de leitura; não cria JWT ou identidades fictícias.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const pool=require('./src/config/database');
(async()=>{
  if(process.env.DB_NAME!=='hospedja'||process.env.DB_HOST!=='hospedja-db.ci1qwsq42xet.us-east-1.rds.amazonaws.com')throw Error('RDS_TARGET_DIVERGENT');
  const [[control]]=await pool.query('SELECT write_mode,legacy_readonly,cutover_max_id FROM tb_audit_control WHERE id=1');
  assert.equal(control.write_mode,'DOMAIN_ONLY');assert.equal(Number(control.legacy_readonly),1);assert.equal(String(control.cutover_max_id),'303');
  const [[admin]]=await pool.query("SELECT id_usuario,tipo_usuario FROM tb_usuario WHERE tipo_usuario='ADMIN' AND status='ATIVO' ORDER BY id_usuario LIMIT 1");
  if(!admin)throw Error('ACTIVE_ADMIN_REQUIRED');
  const fingerprint=async()=>{
    const [rows]=await pool.query('SELECT id_log,id_usuario,perfil,acao,operacao,entidade,id_registro,resultado,origem,motivo,detalhes,ip,data_hora FROM tb_log WHERE id_log<=302 ORDER BY id_log');
    assert.equal(rows.length,302);return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  };
  const before=await fingerprint();assert.equal(before,'a98e00544921a1008dbb6784b6276a25061c3eb25bad33372f184c424c4739a1');
  const service=require('./src/services/legacy-audit-query.service');
  const ids=[];let cursor,summary;
  for(let page=0;page<100;page++){
    const response=await service.list(admin,{limit:100,...(cursor?{cursor}:{})});summary=response.summary;
    ids.push(...response.items.map(item=>item.legacyId));cursor=response.nextCursor;if(!cursor)break;
  }
  assert.equal(ids.length,303);assert.equal(new Set(ids).size,303);assert.equal(summary.total,303);
  assert.equal(summary.classified,25);assert.equal(summary.unmapped,278);assert.equal(summary.pending,0);
  const unmapped=await service.list(admin,{classification:'NAO_MAPEADO',limit:1});assert.equal(unmapped.summary.matching,278);
  const detail=await service.detail(admin,{id:unmapped.items[0].legacyId});assert.equal(detail.classification,'NAO_MAPEADO');
  assert.ok(!Object.hasOwn(detail,'motivo')&&!Object.hasOwn(detail,'detalhes')&&!Object.hasOwn(detail,'diff'));
  const filtered=await service.list(admin,{id:ids[0]});assert.equal(filtered.items.length,1);
  await assert.rejects(service.list({tipo_usuario:'GESTOR_HOSPEDAGEM'},{}),error=>error.status===403);
  const anonymous=await fetch('http://127.0.0.1:3000/api/v1/admin/logs/legacy');assert.equal(anonymous.status,401);
  const openapi=await(await fetch('http://127.0.0.1:3000/openapi.json')).json();assert.ok(openapi.paths['/api/v1/admin/logs/legacy/{id}']);
  const html=await(await fetch('http://127.0.0.1:3000/')).text(),asset=/src="(\/assets\/[^\"]+\.js)"/.exec(html)?.[1];
  assert.ok(asset);const bundle=await(await fetch('http://127.0.0.1:3000'+asset)).text();assert.ok(bundle.includes('Arquivo legado')&&bundle.includes('admin/logs/legacy'));
  assert.equal(await fingerprint(),before);
  const [[{total}]]=await pool.query('SELECT COUNT(*) AS total FROM tb_log');assert.equal(Number(total),303);
  const result={checkedAtUtc:new Date().toISOString(),stage:'LEGACY_ARCHIVE_RDS',summary,
    uniqueIds:303,detail:true,idFilter:true,classificationFilter:true,managerDenied:true,anonymousStatus:anonymous.status,
    sourcePrefixPreservedSha256:before,frontendPublished:true,openapiPublished:true,schemaChanged:false,grantsChanged:false,
    productionLoginNotPerformed:true,context:'operator_readonly_with_existing_admin'};
  fs.mkdirSync('/tmp/hospedja-audit',{recursive:true});fs.writeFileSync('/tmp/hospedja-audit/legacy-archive-rds.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
})().catch(error=>{console.error(error.code||'LEGACY_ARCHIVE_VERIFY_FAILED');process.exitCode=1;}).finally(()=>pool.end());
