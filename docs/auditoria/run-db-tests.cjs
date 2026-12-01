'use strict';
// Replica o job MySQL da CI em schema vazio isolado; não usa seed de usuários.
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json'));
const schemaName='hospedja_audit_db_'+Date.now();
(async()=>{
 const connection=await req('mysql2/promise').createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true});
 try {
   for(const file of ['database/01_schema.sql','aws/02_status_basicos.sql']) {
     const sql=fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'')
       .replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schemaName).replace(/USE hospedja;/g,'USE '+schemaName+';');
     await connection.query(sql);
   }
 } finally {await connection.end();}
 const result=spawnSync(process.execPath,[path.join(root,'node_modules/jest/bin/jest.js'),'--runInBand','--config','jest.db.config.cjs','--json',
   '--outputFile=docs/auditoria/evidencias/L2-db-jest.json'],{cwd:root,stdio:'inherit',env:{...process.env,NODE_ENV:'test',RUN_DB_TESTS:'1',
   DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:schemaName,DB_USER:'root',DB_PASSWORD:'RevisaoLocalRoot#2026',DB_SSL_CA_PATH:'',
   JWT_SECRET:'TESTE_FICTICIO_LOCAL_mais_de_32_caracteres',BCRYPT_ROUNDS:'10',LOG_LEVEL:'error',LOG_FILE:''}});
 console.log('Schema ficticio preservado: '+schemaName);process.exitCode=result.status ?? 1;
})().catch(()=>{console.error('Falha na preparação local do teste MySQL');process.exitCode=1;});
