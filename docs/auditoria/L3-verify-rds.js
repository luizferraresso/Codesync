'use strict';
const pool=require('./src/config/database'),fs=require('node:fs'),crypto=require('node:crypto');
(async()=>{
  const connection=await pool.getConnection();let tested=[];
  try{
    await connection.beginTransaction();
    const attempts=[['INSERT',"INSERT INTO tb_log (acao,resultado) VALUES ('PERMISSION_PROBE','FALHA')"],
      ['UPDATE','UPDATE tb_log SET motivo=motivo WHERE id_log=0'],['DELETE','DELETE FROM tb_log WHERE id_log=0']];
    for(const [operation,sql]of attempts){
      let denied=false;
      try{await connection.query(sql);}catch(error){if(error.code!=='ER_TABLEACCESS_DENIED_ERROR')throw error;denied=true;}
      tested.push({operation,denied});
    }
  }finally{await connection.rollback();connection.release();}
  if(tested.some(result=>!result.denied))throw new Error('LEGACY_NEGATIVE_PERMISSION_TEST_FAILED');
  const [[{legacyCount:before}]]=await pool.query('SELECT COUNT(*) AS legacyCount FROM tb_log');
  const response=await fetch('http://127.0.0.1:3000/api/v1/usuarios/me');
  const requestId=response.headers.get('x-request-id');
  if(response.status!==401||!requestId)throw new Error('HTTP_SECURITY_PROBE_FAILED');
  const [[domain]]=await pool.execute('SELECT event_id,resultado FROM tb_log_seguranca WHERE request_id=?',[requestId]);
  const [[{n:legacyCopies}]]=await pool.execute('SELECT COUNT(*) AS n FROM tb_log WHERE request_id=?',[requestId]);
  const [[{legacyCount:after}]]=await pool.query('SELECT COUNT(*) AS legacyCount FROM tb_log');
  if(!domain||domain.resultado!=='NEGADO'||Number(legacyCopies)!==0||String(before)!==String(after))throw new Error('DOMAIN_ONLY_PROBE_FAILED');
  await require('./src/services/audit-transition.service').confirmReadonly();
  const report=await require('./src/services/audit-reconciliation.service').reconcile();
  if(!report.readyForReadonly)throw new Error('FINAL_RECONCILIATION_FAILED');
  const [[control]]=await pool.query('SELECT write_mode,legacy_readonly,cutover_utc,cutover_max_id FROM tb_audit_control WHERE id=1');
  const [breakdown]=await pool.query('SELECT reason_code,COUNT(*) AS total FROM tb_audit_backfill_result GROUP BY reason_code ORDER BY reason_code');
  const baseline=JSON.parse(fs.readFileSync('/tmp/hospedja-audit/L3-baseline.json','utf8'));
  const fields='id_log,id_usuario,perfil,acao,operacao,entidade,id_registro,resultado,origem,motivo,detalhes,ip,data_hora';
  const [rows]=await pool.execute('SELECT '+fields+' FROM tb_log WHERE id_log<=? ORDER BY id_log',[baseline.maximum]);
  const hash=crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  if(rows.length!==baseline.rows||hash!==baseline.sha256)throw new Error('FINAL_LEGACY_FINGERPRINT_FAILED');
  const result={stage:'L3_COMPLETE_RDS',tested,control,legacyReadable:true,legacyRows:Number(after),legacyPreserved:baseline,
    domainOnlyProof:{requestId,eventId:domain.event_id,status:response.status,legacyCopies:Number(legacyCopies)},breakdown,report};
  fs.writeFileSync('/tmp/hospedja-audit/L3-final-rds.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
})().catch(error=>{console.error(error.code||error.message||'L3_VERIFY_FAILED');process.exitCode=1;}).finally(()=>pool.end());
