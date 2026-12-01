'use strict';
// Somente SELECT/SHOW e geração de arquivo. Nunca executa GRANT/REVOKE.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {plan}=require('../src/audit/grants');
async function prepare(pool) {
  const [[{database,account}]]=await pool.query('SELECT DATABASE() AS `database`,CURRENT_USER() AS account');
  const [rows]=await pool.query('SHOW GRANTS');
  const [actual]=await pool.execute('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  const expected=[...fs.readFileSync(path.join(root,'database/01_schema.sql'),'utf8').matchAll(/CREATE TABLE IF NOT EXISTS\s+(tb_[a-z0-9_]+)/g)].map(match=>match[1]);
  if(expected.length!==actual.length || actual.some(row=>!expected.includes(row.name)))throw new Error('GRANT_SCHEMA_DIVERGENT');
  return plan({rows,database,account,tables:expected});
}
module.exports={prepare};
if(require.main===module){
  const pool=require('../src/config/database');
  prepare(pool).then(sql=>{
    const folder=process.env.NODE_ENV==='production'?path.join(require('node:os').tmpdir(),'hospedja-audit'):path.join(root,'docs/auditoria/evidencias');
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,'L3-grants.sql'),sql);
    console.log('Plano preparado em '+path.join(folder,'L3-grants.sql')+'. Nenhum GRANT/REVOKE foi executado.');
  }).catch(error=>{console.error(['GRANTS_REQUIRE_MANUAL_REVIEW','GRANT_SCHEMA_DIVERGENT','INVALID_GRANT_TARGET'].includes(error.message)?error.message:'READONLY_PLAN_FAILED');process.exitCode=1;})
    .finally(()=>pool.end());
}
