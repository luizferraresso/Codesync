'use strict';
// Ambiente fictício persistente para navegador -> API -> MySQL, sem mocks HTTP.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),mysql=req('mysql2/promise');
const schema='hospedja_audit_l6_'+Date.now(),user='audit_l6_'+schema.slice(-8),url='http://127.0.0.1:3004';
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:schema,DB_USER:user,DB_PASSWORD:'L6Ficticio#2026',
 DB_SSL_CA_PATH:'',JWT_SECRET:'L6_FICTICIO_LOCAL_mais_de_32_caracteres',BCRYPT_ROUNDS:'10',PORT:'3004',LOG_LEVEL:'error',LOG_FILE:''});
let connection,pool;
(async()=>{
  try{const response=await fetch(url+'/health');if(response.ok)throw new Error('PORT_ALREADY_IN_USE');}catch(error){if(error.message==='PORT_ALREADY_IN_USE')throw error;}
  connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true});
  for(const file of ['database/01_schema.sql','database/02_seed.sql'])await connection.query(fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'')
    .replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schema).replace(/USE hospedja;/g,'USE '+schema+';'));
  await req('./database/migrations/004_domain_audit')(connection);
  const hash=await req('bcrypt').hash('ValidacaoLocal#2026',10);
  await connection.execute('UPDATE tb_usuario SET senha_hash=? WHERE id_usuario IN (1,2,3)',[hash]);
  await connection.query(`CREATE USER '${user}'@'%' IDENTIFIED BY 'L6Ficticio#2026'`);
  await connection.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON \`${schema.replace(/_/g,'\\_')}\`.* TO '${user}'@'%'`);
  pool=req('./src/config/database');
  const context=req('./src/audit/context'),catalog=req('./src/services/catalog.service');
  const requestId=randomUUID(),operationId=randomUUID(),admin={id_usuario:'2',tipo_usuario:'ADMIN'};
  await context.run({requestId,operationId,origin:'OPERADOR'},async()=>{
    await catalog.patch('hoteis',admin,'1',{classificacao:5,descricao:'Conteudo privado ficticio CPF 52998224725'});
    await catalog.patch('hoteis',admin,'2',{classificacao:3});
  });
  const transition=req('./src/services/audit-transition.service');
  await transition.run();await transition.markCutover();await transition.run();
  const grants=await req('./scripts/prepare-audit-readonly').prepare(pool);await connection.query(grants);
  await pool.end();pool=null;
  const metadata={schema,user,url,requestId,operationId,adminEmail:'admin@hospedja.example',managerEmail:'gestor@hospedja.example',clientEmail:'cliente@hospedja.example',productionChanged:false};
  fs.writeFileSync(path.join(__dirname,'evidencias/L6-demo.json'),JSON.stringify(metadata,null,2)+'\n');
  const log=fs.openSync(path.join(__dirname,'evidencias/L6-api.log'),'a');
  const child=spawn(process.execPath,['src/server.js'],{cwd:root,env:{...process.env},detached:true,windowsHide:true,stdio:['ignore',log,log]});
  child.unref();fs.closeSync(log);
  for(let n=0;n<30;n++){
    await new Promise(resolve=>setTimeout(resolve,500));
    try{if((await fetch(url+'/health')).ok){console.log('Ambiente ficticio L6 pronto em '+url);return;}}catch{}
  }
  throw new Error('LOCAL_API_NOT_READY');
})().catch(error=>{console.error(error.code||error.message||'L6_SETUP_FAILED');process.exitCode=1;})
.finally(async()=>{if(pool)await pool.end();if(connection)await connection.end();});
