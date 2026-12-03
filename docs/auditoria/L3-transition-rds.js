'use strict';
// Executado somente pelo operador no contêiner L3; nenhum payload/segredo é exibido.
const fs=require('node:fs'),crypto=require('node:crypto');
const pool=require('./src/config/database');
const transition=require('./src/services/audit-transition.service');
const reconcile=require('./src/services/audit-reconciliation.service').reconcile;
const folder='/tmp/hospedja-audit';
const proof='/tmp/hospedja-audit/L3-baseline.json';
const fields='id_log,id_usuario,perfil,acao,operacao,entidade,id_registro,resultado,origem,motivo,detalhes,ip,data_hora';
const hash=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
async function legacyFingerprint(max) {
  const [rows]=await pool.execute('SELECT '+fields+' FROM tb_log WHERE id_log<=? ORDER BY id_log',[max]);
  return {rows:rows.length,sha256:hash(rows)};
}
(async()=>{
  if(process.env.DB_HOST!=='hospedja-db.ci1qwsq42xet.us-east-1.rds.amazonaws.com'||process.env.DB_NAME!=='hospedja')throw new Error('RDS_TARGET_DIVERGENT');
  fs.mkdirSync(folder,{recursive:true});
  const [[state]]=await pool.query('SELECT write_mode,cutover_utc FROM tb_audit_control WHERE id=1');
  if(state.write_mode!=='DUAL'||state.cutover_utc)throw new Error('UNEXPECTED_INITIAL_CONTROL');
  const [[mark]]=await pool.query('SELECT COALESCE(MAX(id_log),0) AS maximum FROM tb_log');
  const baseline={maximum:String(mark.maximum),...await legacyFingerprint(mark.maximum)};
  fs.writeFileSync(proof,JSON.stringify(baseline));
  // Recusa sem credenciais, aguardada e correlacionada antes da resposta.
  const response=await fetch('http://127.0.0.1:3000/api/v1/usuarios/me');
  if(response.status!==401)throw new Error('DUAL_HTTP_EXPECTED_401');
  const requestId=response.headers.get('x-request-id');
  const [[native]]=await pool.execute('SELECT event_id,resultado FROM tb_log_seguranca WHERE request_id=?',[requestId]);
  const [[legacy]]=await pool.execute('SELECT event_id,resultado FROM tb_log WHERE request_id=?',[requestId]);
  if(!native || !legacy || native.event_id!==legacy.event_id || native.resultado!=='NEGADO' || legacy.resultado!=='NEGADO')throw new Error('DUAL_COPY_NOT_CONFIRMED');
  console.log(JSON.stringify({stage:'DUAL_PROOF',requestId,eventId:native.event_id,status:401,legacyBaseline:baseline}));
  let report;
  for(let retry=0;retry<4;retry++){
    await transition.run({batchSize:100});report=await reconcile();
    if(report.unprocessed===0&&!report.legacyTailAfterBoundary)break;
  }
  if(report.source!==report.processed||report.mismatches||report.missingTargets||report.missingSource||report.duplicates||report.legacyTailAfterBoundary)throw new Error('BEFORE_CUTOVER_RECONCILIATION_FAILED');
  console.log(JSON.stringify({stage:'BEFORE_CUTOVER',report}));
  const marker=await transition.markCutover();
  await transition.run({batchSize:100});report=await reconcile();
  if(!report.readyForReadonly)throw new Error('AFTER_CUTOVER_RECONCILIATION_FAILED');
  const after=await legacyFingerprint(baseline.maximum);
  if(after.rows!==baseline.rows||after.sha256!==baseline.sha256)throw new Error('LEGACY_FINGERPRINT_DIVERGENT');
  const sql=await require('./scripts/prepare-audit-readonly').prepare(pool);
  fs.writeFileSync(folder+'/L3-grants.sql',sql);
  fs.writeFileSync(folder+'/L3-rds-reconciliation.json',JSON.stringify(report,null,2));
  const [[identity]]=await pool.query('SELECT CURRENT_USER() AS account,DATABASE() AS db');
  const [grants]=await pool.query('SHOW GRANTS');
  const grantsSha=hash(grants);
  const planSha=crypto.createHash('sha256').update(sql).digest('hex');
  fs.writeFileSync(folder+'/L3-grant-plan.json',JSON.stringify({account:identity.account,database:identity.db,planSha,grantsSha,baseline,marker,report},null,2));
  console.log(JSON.stringify({stage:'CUTOVER_READY',marker,legacyPreserved:after,account:identity.account,planSha,grantsSha,report}));
})().catch(error=>{console.error(error.code||error.message||'L3_TRANSITION_FAILED');process.exitCode=1;}).finally(()=>pool.end());
