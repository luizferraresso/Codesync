'use strict';
const transaction=require('../audit/transaction');
const control=require('../audit/control');
const {classify}=require('../audit/legacy-map');
const backfill=require('../repositories/audit-backfill.repository');
const checkpointName='tb_log_v1';
async function markCutover() {
  return transaction.run(async tx=>{
    const current=await control.get(tx,true);
    if(current.write_mode==='DOMAIN_ONLY' && current.cutover_utc!==null)return current;
    const [[{maximum}]]=await tx.execute('SELECT COALESCE(MAX(id_log),0) AS maximum FROM tb_log');
    await tx.execute("UPDATE tb_audit_control SET write_mode='DOMAIN_ONLY',cutover_utc=UTC_TIMESTAMP(6),cutover_max_id=?,atualizado_em=UTC_TIMESTAMP(6) WHERE id=1",[maximum]);
    return control.get(tx,true);
  });
}
async function prepareBackfill() {
  return transaction.run(async tx=>{
    const state=await control.get(tx);
    const [[{maximum}]]=await tx.execute('SELECT COALESCE(MAX(id_log),0) AS maximum FROM tb_log');
    const high=String(state.cutover_max_id ?? maximum);
    await tx.execute('INSERT IGNORE INTO tb_audit_backfill_checkpoint (name,high_watermark) VALUES (?,?)',[checkpointName,high]);
    const [[checkpoint]]=await tx.execute('SELECT * FROM tb_audit_backfill_checkpoint WHERE name=? FOR UPDATE',[checkpointName]);
    if(BigInt(high)>BigInt(checkpoint.high_watermark))await tx.execute("UPDATE tb_audit_backfill_checkpoint SET high_watermark=?,status='EXECUTANDO',atualizado_em=UTC_TIMESTAMP(6) WHERE name=?",[high,checkpointName]);
    return high;
  });
}
async function batch(limit=200) {
  if(!Number.isInteger(limit)||limit<1||limit>1000)throw new Error('INVALID_BATCH_SIZE');
  return transaction.run(async tx=>{
    const [[checkpoint]]=await tx.execute('SELECT * FROM tb_audit_backfill_checkpoint WHERE name=? FOR UPDATE',[checkpointName]);
    if(!checkpoint)throw new Error('BACKFILL_NOT_PREPARED');
    const [rows]=await tx.execute(`SELECT id_log,event_id,request_id,operation_id,evento,acao,operacao,entidade,id_registro,resultado,origem,
      id_usuario,perfil,actor_id_original,actor_profile,subject_id_original,entidade_id_original,hotel_id_original,ocorrido_em,data_hora,motivo,diff
      FROM tb_log WHERE id_log>? AND id_log<=? ORDER BY id_log LIMIT ?`,[checkpoint.last_id,checkpoint.high_watermark,String(limit)]);
    let imported=0,unmapped=0;
    for(const row of rows) {
      const resolved=classify(row);
      let reason=resolved.reason;
      if(resolved.event){reason=await backfill.insert(resolved.event,tx);imported++;}else unmapped++;
      await tx.execute(`INSERT INTO tb_audit_backfill_result (legacy_id_log,domain,event_id,status,reason_code) VALUES (?,?,?,?,?)`,
        [row.id_log,resolved.event?.domain ?? null,resolved.event?.eventId ?? null,resolved.event?'IMPORTADO':'NAO_MAPEADO',reason]);
    }
    const done=rows.length<limit || String(rows.at(-1)?.id_log)===String(checkpoint.high_watermark);
    const last=done?checkpoint.high_watermark:rows.at(-1).id_log;
    await tx.execute('UPDATE tb_audit_backfill_checkpoint SET last_id=?,status=?,atualizado_em=UTC_TIMESTAMP(6) WHERE name=?',
      [last,done?'CONCLUIDO':'EXECUTANDO',checkpointName]);
    return {processed:rows.length,imported,unmapped,lastId:String(last),highWatermark:String(checkpoint.high_watermark),done};
  });
}
async function run({batchSize=200,maxBatches=100000,onBatch=()=>{}}={}) {
  if(!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>100000)throw new Error('INVALID_BATCH_COUNT');
  await prepareBackfill();
  let result;
  for(let n=0;n<maxBatches;n++){result=await batch(batchSize);await onBatch(result);if(result.done)break;}
  return result;
}
async function confirmReadonly() {
  const report=await require('./audit-reconciliation.service').reconcile();
  if(!report.readyForReadonly)throw new Error('READONLY_RECONCILIATION_REQUIRED');
  return transaction.run(async tx=>{
    const [[{database}]]=await tx.query('SELECT DATABASE() AS `database`');
    const [rows]=await tx.query('SHOW GRANTS');
    const grants=require('../audit/grants').analyze(rows,database);
    if(grants.manualReview || grants.schemaWrites.length || grants.legacyWrites.length)throw new Error('LEGACY_STILL_WRITABLE');
    await control.get(tx,true);
    await tx.execute('UPDATE tb_audit_control SET legacy_readonly=1,atualizado_em=UTC_TIMESTAMP(6) WHERE id=1');
    return {legacyReadonly:true};
  });
}
module.exports={markCutover,prepareBackfill,batch,run,confirmReadonly,checkpointName};
