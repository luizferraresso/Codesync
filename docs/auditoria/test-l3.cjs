'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{spawnSync}=require('node:child_process');
const {randomUUID,createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),mysql=req('mysql2/promise');
const suffix=Date.now(),schemaName='hospedja_audit_l3_'+suffix,user='audit_l3_'+String(suffix).slice(-8);
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:schemaName,DB_USER:'root',DB_PASSWORD:'RevisaoLocalRoot#2026',
 DB_SSL_CA_PATH:'',JWT_SECRET:'L3_FICTICIO_LOCAL_mais_de_32_caracteres',LOG_LEVEL:'error',LOG_FILE:'',BCRYPT_ROUNDS:'10'});
const results=[];let connection,pool,hotel,historicalId,unknownId,sourceFingerprint;
async function q(sql,values=[]){return(await connection.execute(sql,values))[0];}
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',error:e.message});}console.log(results.at(-1).status+': '+name);}
const fingerprint=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
(async()=>{
 connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true});
 for(const file of ['database/01_schema.sql','database/02_seed.sql'])await connection.query(fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'')
   .replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schemaName).replace(/USE hospedja;/g,'USE '+schemaName+';'));
 pool=req('./src/config/database');
 const catalog=req('./src/services/catalog.service'),audit=req('./src/services/domain-audit.service');
 const transition=req('./src/services/audit-transition.service'),reconcile=req('./src/services/audit-reconciliation.service').reconcile;
 const admin={id_usuario:'2',tipo_usuario:'ADMIN'};
 await test('Escrita dupla confirma negócio, domínio e legado com o mesmo UUID e correlação',async()=>{
   hotel=await catalog.create('hoteis',admin,{nome:'Hotel L3',categoria:'HOTEL'});
   const [domain]=await q('SELECT event_id,request_id,operation_id,ocorrido_em,diff FROM tb_log_hotel WHERE entidade_id_original=?',[hotel.id_hotel]);
   const [legacy]=await q('SELECT event_id,request_id,operation_id,ocorrido_em,diff FROM tb_log WHERE event_id=?',[domain.event_id]);
   assert.deepEqual(legacy,domain);assert.doesNotMatch(JSON.stringify(domain),/Hotel L3/);
 });
 await test('Falha na ponte legada reverte domínio e operação de negócio',async()=>{
   const bridge=req('./src/repositories/legacy-audit.repository'),original=bridge.insert;
   bridge.insert=async(event,...args)=>{if(event.result==='SUCESSO')throw new Error('ponte indisponivel');return original(event,...args);};
   const before=(await q("SELECT COUNT(*) n FROM tb_log_hotel WHERE resultado='SUCESSO'"))[0].n;
   try{await assert.rejects(catalog.create('hoteis',admin,{nome:'Hotel ponte reverte'}));}finally{bridge.insert=original;}
   assert.equal((await q("SELECT COUNT(*) n FROM tb_hotel WHERE nome='Hotel ponte reverte'"))[0].n,0);
   assert.equal((await q("SELECT COUNT(*) n FROM tb_log_hotel WHERE resultado='SUCESSO'"))[0].n,before);
 });
 await test('Replay de UUID em DUAL não duplica nenhum dos destinos',async()=>{
   const event={event:'HOTEL_ALTERADO',eventId:randomUUID(),entityId:hotel.id_hotel};
   await Promise.all([audit.independent(event),audit.independent(event)]);
   for(const table of ['tb_log','tb_log_hotel'])assert.equal((await q(`SELECT COUNT(*) n FROM ${table} WHERE event_id=?`,[event.eventId]))[0].n,1);
 });
 await test('Prepara legado conhecido, desconhecido e irrecuperável sem resolver por estado atual',async()=>{
   const insert=async(action,entity,operation,id,result='SUCESSO')=>{
     const [row]=await connection.execute(`INSERT INTO tb_log (acao,entidade,operacao,id_registro,id_usuario,perfil,resultado,motivo,data_hora)
       VALUES (?,?,?,?,2,'ADMIN',?,'CPF 52998224725 JWT eyJhbGciOiJ mensagem integral','2018-06-02 12:30:00')`,[action,entity,operation,id,result]);return row.insertId;
   };
   historicalId=await insert('HOTEIS_PATCH','HOTEIS','PATCH',hotel.id_hotel);
   unknownId=await insert('UNKNOWN_POST','UNKNOWN','POST',null,'FALHA');
   await insert('CADASTRO','AUTH','POST',null);await insert('VINCULO_GESTOR','HOTEIS','POST',hotel.id_hotel);
   await insert('AUTENTICACAO','AUTH','POST',null,'NEGADO');
   sourceFingerprint=fingerprint(await q('SELECT * FROM tb_log ORDER BY id_log'));
 });
 await test('Backfill interrompido confirma lote e checkpoint; retomada não duplica',async()=>{
   const first=await transition.run({batchSize:2,maxBatches:1});assert.equal(first.processed,2);assert.equal(first.done,false);
   const [checkpoint]=await q("SELECT last_id,status FROM tb_audit_backfill_checkpoint WHERE name='tb_log_v1'");assert.equal(String(checkpoint.last_id),first.lastId);
   await transition.run({batchSize:2});
   const [count]=await q('SELECT COUNT(*) n FROM tb_audit_backfill_result');
   const replay=await transition.run({batchSize:2});assert.equal(replay.processed,0);
   assert.equal((await q('SELECT COUNT(*) n FROM tb_audit_backfill_result'))[0].n,count.n);
 });
 await test('Importação preserva data original; diffs, motivo livre e correlações desconhecidas ficam nulos',async()=>{
   const [row]=await q("SELECT ocorrido_em,diff,motivo,request_id,operation_id,legacy_source,legacy_id_log FROM tb_log_hotel WHERE legacy_source='tb_log' AND legacy_id_log=?",[historicalId]);
   assert.match(row.ocorrido_em,/^2018-06-02 12:30:00(?:\.000000)?$/);assert.equal(row.diff,null);assert.equal(row.motivo,null);
   assert.equal(row.request_id,null);assert.equal(row.operation_id,null);assert.equal(row.legacy_source,'tb_log');
   assert.doesNotMatch(JSON.stringify(row),/52998224725|eyJhbGciOiJ|mensagem integral/);
 });
 await test('Legado desconhecido ou sem vínculo permanece exclusivamente no arquivo original',async()=>{
   const [row]=await q('SELECT status,domain,event_id,reason_code FROM tb_audit_backfill_result WHERE legacy_id_log=?',[unknownId]);
   assert.equal(row.status,'NAO_MAPEADO');assert.equal(row.domain,null);assert.equal(row.event_id,null);assert.equal(row.reason_code,'UNKNOWN_PRODUCER');
   assert.equal(fingerprint(await q('SELECT * FROM tb_log ORDER BY id_log')),sourceFingerprint);
 });
 await test('Falha no meio do lote reverte importações e checkpoint; retomada recupera o lote inteiro',async()=>{
   for(let n=0;n<2;n++)await q("INSERT INTO tb_log (acao,entidade,operacao,id_registro,resultado,data_hora) VALUES ('HOTEIS_PATCH','HOTEIS','PATCH',?,'SUCESSO','2019-01-01 00:00:00')",[hotel.id_hotel]);
   await transition.prepareBackfill();
   const [before]=await q("SELECT last_id FROM tb_audit_backfill_checkpoint WHERE name='tb_log_v1'");
   const [count]=await q('SELECT COUNT(*) n FROM tb_audit_backfill_result');
   const repository=req('./src/repositories/audit-backfill.repository'),original=repository.insert;let calls=0;
   repository.insert=async(...args)=>{if(++calls===2)throw new Error('interrupcao no segundo registro');return original(...args);};
   try{await assert.rejects(transition.batch(100));}finally{repository.insert=original;}
   assert.equal(String((await q("SELECT last_id FROM tb_audit_backfill_checkpoint WHERE name='tb_log_v1'"))[0].last_id),String(before.last_id));
   assert.equal((await q('SELECT COUNT(*) n FROM tb_audit_backfill_result'))[0].n,count.n);
   await transition.run();assert.equal((await q('SELECT COUNT(*) n FROM tb_audit_backfill_result'))[0].n,count.n+2);
 });
 await test('Backfill preserva IDs originais mesmo com entidade e autor excluídos',async()=>{
   const [actor]=await connection.execute("INSERT INTO tb_usuario (nome,email,cpf,senha_hash) VALUES ('Autor ficticio L3','autor-l3@example.test','39053344705','hash-ficticio')");
   const [entity]=await connection.execute("INSERT INTO tb_hotel (nome) VALUES ('Entidade ficticia excluida')");
   const [legacy]=await connection.execute(`INSERT INTO tb_log (acao,entidade,operacao,id_registro,entidade_id_original,id_usuario,actor_id_original,perfil,resultado,data_hora)
     VALUES ('HOTEIS_DELETE','HOTEIS','DELETE',?,?,?,?,'ADMIN','SUCESSO','2019-01-02 00:00:00')`,[entity.insertId,entity.insertId,actor.insertId,actor.insertId]);
   await q('DELETE FROM tb_hotel WHERE id_hotel=?',[entity.insertId]);await q('DELETE FROM tb_usuario WHERE id_usuario=?',[actor.insertId]);
   await transition.run();
   const [row]=await q("SELECT id_hotel,actor_id,entidade_id_original,actor_id_original FROM tb_log_hotel WHERE legacy_source='tb_log' AND legacy_id_log=?",[legacy.insertId]);
   assert.equal(row.id_hotel,null);assert.equal(row.actor_id,null);assert.equal(String(row.entidade_id_original),String(entity.insertId));assert.equal(String(row.actor_id_original),String(actor.insertId));
 });
 await test('Reconciliação detecta volumes, correspondências e request_id sem lacunas',async()=>{
   const report=await reconcile();assert.equal(report.source,report.processed);assert.equal(report.missingTargets,0);assert.equal(report.mismatches,0);
   assert.equal(report.duplicates,0);assert.ok(report.unmapped>=3);assert.ok(report.requestIdSamples.length);assert.equal(report.readyForReadonly,false);
 });
 await test('Reconciliação detecta corrupção de resultado e não libera somente leitura',async()=>{
   await q("UPDATE tb_log_hotel SET resultado='FALHA' WHERE legacy_source='tb_log' AND legacy_id_log=?",[historicalId]);
   try{const report=await reconcile();assert.equal(report.mismatches,1);assert.equal(report.readyForReadonly,false);}
   finally{await q("UPDATE tb_log_hotel SET resultado='SUCESSO' WHERE legacy_source='tb_log' AND legacy_id_log=?",[historicalId]);}
 });
 await test('Novo lote estende checkpoint; dois executores simultâneos não duplicam',async()=>{
   await catalog.patch('hoteis',admin,hotel.id_hotel,{status:'INATIVO'});
   await transition.prepareBackfill();await Promise.all([transition.batch(1),transition.batch(1)]);
   const report=await reconcile();assert.equal(report.unprocessed,0);assert.equal(report.mismatches,0);
 });
 await test('Cutover fixa UTC e máximo; operação seguinte grava apenas no domínio',async()=>{
   const marker=await transition.markCutover();assert.equal(marker.write_mode,'DOMAIN_ONLY');assert.ok(marker.cutover_utc);
   const maximum=String((await q('SELECT MAX(id_log) maximum FROM tb_log'))[0].maximum);
   assert.equal(String(marker.cutover_max_id),maximum);
   await catalog.patch('hoteis',admin,hotel.id_hotel,{status:'ATIVO'});
   assert.equal(String((await q('SELECT MAX(id_log) maximum FROM tb_log'))[0].maximum),maximum);
   await transition.run();assert.equal((await reconcile()).readyForReadonly,true);
   assert.equal((await transition.markCutover()).cutover_utc,marker.cutover_utc);
 });
 await test('Linha legada posterior ao corte bloqueia confirmação de somente leitura',async()=>{
   const [row]=await connection.execute("INSERT INTO tb_log (acao,resultado) VALUES ('UNKNOWN_POST','FALHA')");
   try{const report=await reconcile();assert.equal(report.legacyTailAfterBoundary,true);assert.equal(report.readyForReadonly,false);}
   finally{await q('DELETE FROM tb_log WHERE id_log=?',[row.insertId]);}
 });
 await test('Privilégios locais: plano preserva outros destinos e bloqueia INSERT/UPDATE/DELETE de tb_log',async()=>{
   await connection.query(`CREATE USER '${user}'@'%' IDENTIFIED BY 'L3Ficticio#2026'`);
   await connection.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON \`${schemaName.replace(/_/g,'\\_')}\`.* TO '${user}'@'%'`);
   let app=await mysql.createConnection({host:'127.0.0.1',port:3309,user,password:'L3Ficticio#2026',database:schemaName});
   let sql;try{sql=await req('./scripts/prepare-audit-readonly').prepare(app);}finally{await app.end();}
   await connection.query(sql);
   app=await mysql.createConnection({host:'127.0.0.1',port:3309,user,password:'L3Ficticio#2026',database:schemaName});
   try{
     assert.ok((await app.execute('SELECT COUNT(*) n FROM tb_log'))[0].length);
     for(const statement of ["INSERT INTO tb_log (acao,resultado) VALUES ('NEGADO','FALHA')","UPDATE tb_log SET motivo='negado' WHERE id_log=1",'DELETE FROM tb_log WHERE id_log=1'])
       await assert.rejects(app.execute(statement),error=>error.code==='ER_TABLEACCESS_DENIED_ERROR');
     await app.execute("INSERT INTO tb_hotel (nome) VALUES ('Hotel apos grants')");
   }finally{await app.end();}
   const code="(async()=>{await require('./src/services/audit-transition.service').confirmReadonly();await require('./src/services/catalog.service').create('hoteis',{id_usuario:'2',tipo_usuario:'ADMIN'},{nome:'Servico apos grants'});await require('./src/config/database').end();})().catch(()=>{process.exitCode=1;require('./src/config/database').end();});";
   const child=spawnSync(process.execPath,['-e',code],{cwd:root,encoding:'utf8',env:{...process.env,DB_USER:user,DB_PASSWORD:'L3Ficticio#2026'}});
   assert.equal(child.status,0,'Aplicação com conta limitada precisa confirmar estado e gravar no domínio');
   assert.equal(Number((await q('SELECT legacy_readonly FROM tb_audit_control'))[0].legacy_readonly),1);
   assert.equal((await q("SELECT COUNT(*) n FROM tb_hotel WHERE nome='Servico apos grants'"))[0].n,1);
 });
 fs.writeFileSync(path.join(__dirname,'evidencias/L3-reconciliacao-local.json'),JSON.stringify(await reconcile(),null,2)+'\n');
})().catch(e=>{results.push({name:'Preparação/execução',status:'FAIL',error:e.message});console.error('L3_SETUP_FAILED');})
.finally(async()=>{
 if(pool)await pool.end();if(connection)await connection.end();
 fs.writeFileSync(path.join(__dirname,'evidencias/L3-integracao.json'),JSON.stringify({stage:'L3',schema:schemaName,productionChanged:false,
   passed:results.filter(row=>row.status==='PASS').length,failed:results.filter(row=>row.status==='FAIL').length,results},null,2)+'\n');
 if(results.some(row=>row.status==='FAIL'))process.exitCode=1;
});
