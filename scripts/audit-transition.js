'use strict';
// CLI operacional; não é importado por nenhuma rota HTTP. Não altera GRANT.
const fs=require('node:fs'),path=require('node:path');
const commands=new Set(['backfill','reconcile','cutover','confirm-readonly']);
const command=process.argv[2];
const pool=require('../src/config/database');
(async()=>{
 if(!commands.has(command))throw new Error('Uso: node scripts/audit-transition.js backfill|reconcile|cutover|confirm-readonly [--confirm-cutover]');
 const service=require('../src/services/audit-transition.service');
 if(command==='cutover') {
   if(!process.argv.includes('--confirm-cutover'))throw new Error('Cutover exige --confirm-cutover após snapshot e validação da aplicação em escrita dupla');
   const before=await require('../src/services/audit-reconciliation.service').reconcile();
   if(before.source!==before.processed || before.mismatches || before.missingTargets || before.missingSource || before.duplicates || before.legacyTailAfterBoundary)
     throw new Error('Reconciliação incompleta ou divergente; concluir backfill e revisar antes do cutover');
   console.log(JSON.stringify(await service.markCutover(),null,2));
 } else if(command==='confirm-readonly') {
   console.log(JSON.stringify(await service.confirmReadonly(),null,2));
 } else if(command==='backfill') {
   console.log(JSON.stringify(await service.run({onBatch:batch=>console.log(JSON.stringify(batch))}),null,2));
 } else {
   const report=await require('../src/services/audit-reconciliation.service').reconcile();
   const folder=process.env.NODE_ENV==='production'?path.join(require('node:os').tmpdir(),'hospedja-audit'):path.resolve(__dirname,'../docs/auditoria/evidencias');
   fs.mkdirSync(folder,{recursive:true});
   fs.writeFileSync(path.join(folder,'L3-reconciliacao.json'),JSON.stringify(report,null,2)+'\n');
   console.log(JSON.stringify(report,null,2));
 }
})().catch(error=>{
 console.error(['backfill','reconcile'].includes(command)?'AUDIT_TRANSITION_FAILED':error.message);
 process.exitCode=1;
}).finally(()=>pool.end());
