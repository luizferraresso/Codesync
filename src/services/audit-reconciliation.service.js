'use strict';
const transaction=require('../audit/transaction');
const domains=require('../audit/domains');
const {classify}=require('../audit/legacy-map');
const matches=require('../audit/event-facts');
const fields=['evento','resultado','entidade_id_original','actor_id_original','actor_profile','subject_id_original','hotel_id_original','origem','motivo','diff','request_id','operation_id','ocorrido_em'];
// Comparação textual de DATETIME UTC, normalizando só a precisão, sem converter fuso.
const dateKey=value=>value===null?null:(value.includes('.')?value.split('.')[0]+'.'+value.split('.')[1].padEnd(6,'0'):value+'.000000');
async function reconcile() {
 return transaction.run(async tx=>{
  const state=await require('../audit/control').get(tx);
  const [[checkpoint]]=await tx.execute('SELECT * FROM tb_audit_backfill_checkpoint WHERE name=?',['tb_log_v1']);
  const [[{maximum}]]=await tx.execute('SELECT COALESCE(MAX(id_log),0) AS maximum FROM tb_log');
  const high=String(state.cutover_max_id ?? checkpoint?.high_watermark ?? maximum);
  const [[{source}]]=await tx.execute('SELECT COUNT(*) AS source FROM tb_log WHERE id_log<=?',[high]);
  const [[{processed,imported,unmapped}]]=await tx.execute(`SELECT COUNT(*) AS processed,COALESCE(SUM(status='IMPORTADO'),0) AS imported,
    COALESCE(SUM(status='NAO_MAPEADO'),0) AS unmapped FROM tb_audit_backfill_result WHERE legacy_id_log<=?`,[high]);
  const [volumes]=await tx.execute(`SELECT COALESCE(b.domain,'LEGADO_NAO_MAPEADO') AS domain,s.resultado AS result,COUNT(*) AS total
    FROM tb_audit_backfill_result b JOIN tb_log s ON s.id_log=b.legacy_id_log WHERE b.legacy_id_log<=? GROUP BY b.domain,s.resultado ORDER BY domain,result`,[high]);
  const [[{missingSource}]]=await tx.execute('SELECT COUNT(*) AS missingSource FROM tb_audit_backfill_result b LEFT JOIN tb_log s ON s.id_log=b.legacy_id_log WHERE b.legacy_id_log<=? AND s.id_log IS NULL',[high]);
  let missingTargets=0,mismatches=0,duplicates=0;
  const requestIdSamples=[];
  for(const cfg of Object.values(domains)) {
    const [[{missing}]]=await tx.execute(`SELECT COUNT(*) AS missing FROM tb_audit_backfill_result b LEFT JOIN ${cfg.table} d ON d.event_id=b.event_id
      WHERE b.legacy_id_log<=? AND b.domain=? AND b.status='IMPORTADO' AND d.event_id IS NULL`,[high,cfg.domain]);missingTargets+=Number(missing);
    const [[{duplicate}]]=await tx.execute(`SELECT COUNT(*) AS duplicate FROM (SELECT event_id FROM ${cfg.table} GROUP BY event_id HAVING COUNT(*)>1) AS duplicated`);duplicates+=Number(duplicate);
    let last='0';
    for(;;) {
      const [rows]=await tx.execute(`SELECT s.id_log,s.event_id,s.request_id,s.operation_id,s.evento,s.acao,s.operacao,s.entidade,s.id_registro,s.resultado,s.origem,
        s.id_usuario,s.perfil,s.actor_id_original,s.actor_profile,s.subject_id_original,s.entidade_id_original,s.hotel_id_original,s.ocorrido_em,s.data_hora,s.motivo,s.diff,
        ${fields.map(field=>'d.'+field+' AS target_'+field).join(',')}
        FROM tb_audit_backfill_result b JOIN tb_log s ON s.id_log=b.legacy_id_log JOIN ${cfg.table} d ON d.event_id=b.event_id
        WHERE b.legacy_id_log>? AND b.legacy_id_log<=? AND b.domain=? AND b.status='IMPORTADO' ORDER BY b.legacy_id_log LIMIT 200`,[last,high,cfg.domain]);
      for(const row of rows) {
        const expected=classify(row).event;
        const target=Object.fromEntries(fields.map(field=>[field,row['target_'+field]]));
        if(!expected || !matches(target,expected) || dateKey(target.ocorrido_em)!==dateKey(expected.occurredAt) ||
          target.request_id!==expected.requestId || target.operation_id!==expected.operationId)mismatches++;
        else if(expected.requestId && requestIdSamples.length<5)requestIdSamples.push({domain:cfg.domain,requestId:expected.requestId,matched:true});
      }
      if(rows.length<200)break;last=String(rows.at(-1).id_log);
    }
  }
  const tail=BigInt(maximum)>BigInt(high);
  const ready=state.write_mode==='DOMAIN_ONLY' && Boolean(state.cutover_utc) && !tail && checkpoint?.status==='CONCLUIDO' &&
    BigInt(checkpoint.high_watermark)>=BigInt(high) && Number(source)===Number(processed) && Number(missingSource)===0 && missingTargets===0 && mismatches===0 && duplicates===0;
  return {checkedAtUtc:new Date().toISOString(),mode:state.write_mode,cutoverUtc:state.cutover_utc,highWatermark:high,
    source:Number(source),processed:Number(processed),imported:Number(imported),unmapped:Number(unmapped),unprocessed:Number(source)-Number(processed),
    missingSource:Number(missingSource),missingTargets,mismatches,duplicates,legacyTailAfterBoundary:tail,volumes,requestIdSamples,readyForReadonly:ready};
 });
}
module.exports={reconcile};
