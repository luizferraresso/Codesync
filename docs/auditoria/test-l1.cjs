'use strict';
// L1: somente MySQL fictício local, porta fixa 3309; schemas próprios não são apagados.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..');
const req=createRequire(path.join(root,'package.json'));
const mysql=req('mysql2/promise');
const migration=req('./database/migrations/004_domain_audit');
const domains=req('./src/audit/domains');
const results=[];
const port=process.env.AUDIT_L1_PORT||'3309';
if(!['3309','3310'].includes(port))throw new Error('Porta fora dos ambientes locais autorizados para o teste L1');
const reportSuffix=port==='3310'?'-mysql84':'';
let conn;
async function test(name,fn){try{const details=await fn();results.push({name,status:'PASS',details});}catch(e){results.push({name,status:'FAIL',error:e.message});}console.log(results.at(-1).status+': '+name+(results.at(-1).error?' '+results.at(-1).error:''));}
const now=Date.now();
const upgrade='hospedja_audit_l1_upgrade_'+now;
const fresh='hospedja_audit_l1_fresh_'+now;
const schema=text=>text.replace(/^\uFEFF/,'').replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+conn.auditSchema).replace(/USE hospedja;/g,'USE '+conn.auditSchema+';');
async function q(sql,params=[]){return (await conn.query(sql,params))[0];}
(async()=>{
 conn=await mysql.createConnection({host:'127.0.0.1',port:Number(port),user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true,supportBigNumbers:true,bigNumberStrings:true});
 await q("SET time_zone='+00:00'");
 conn.auditSchema=upgrade;
 await q(schema(fs.readFileSync(path.join(__dirname,'schema-L0.sql'),'utf8')));
 await q(schema(fs.readFileSync(path.join(root,'database/02_seed.sql'),'utf8')));
 const [oldLog]=await conn.execute("INSERT INTO tb_log_hotel (id_hotel,id_usuario,acao,campo_alterado,valor_anterior,valor_novo) VALUES (1,2,'UPDATE','nome','Historico ficticio A','Historico ficticio B')");
 const before=await q('SELECT id_log,acao,motivo,detalhes,data_hora FROM tb_log ORDER BY id_log');
 await test('Migração aditiva aplica ao schema L0 com seed e log setorial existente',async()=>{
   await migration(conn);
   const [tables]=await q("SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()");assert.equal(Number(tables.total),48);
   return {tables:tables.total};
 });
 await test('Legado preserva campos e timestamp; não inventa diff nem resultado setorial',async()=>{
   const [after]=await q('SELECT * FROM tb_log_hotel WHERE id_log_hotel=?',[oldLog.insertId]);
   assert.equal(after.valor_anterior,'Historico ficticio A');assert.equal(after.valor_novo,'Historico ficticio B');assert.equal(after.diff,null);assert.equal(after.resultado,null);
   assert.match(after.event_id,/^[0-9a-f-]{36}$/i);assert.equal(after.legacy_source,'tb_log_hotel');
   assert.equal(String(after.legacy_id_log),String(oldLog.insertId));
   assert.deepEqual(await q('SELECT id_log,acao,motivo,detalhes,data_hora FROM tb_log ORDER BY id_log'),before);
 });
 await test('13 tabelas setoriais e tb_log têm colunas comuns e índices; cinco destinos novos existem',async()=>{
   const required=['event_id','request_id','operation_id','evento','resultado','motivo','origem','actor_id','actor_profile','subject_id','entidade_id_original','ocorrido_em','registrado_em','legacy_source','legacy_id_log','metadados','diff'];
   for(const cfg of [{table:'tb_log',short:'legacy'},...Object.values(domains)]){
     const fields=await q('SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[cfg.table]);
     for(const col of required)assert.ok(fields.some(f=>f.name===col),cfg.table+'.'+col);
     const rows=await q('SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[cfg.table]);
     assert.equal(rows.filter(r=>/^(ix|uq)_la_/.test(r.name)).length,9,cfg.table);
   }
 });
 await test('Excluir entidade e autor não apaga evento e preserva identificadores originais',async()=>{
   const [user]=await conn.execute("INSERT INTO tb_usuario (nome,email,cpf,senha_hash) VALUES ('Autor local ficticio',?,'39053344705','hash-ficticio')",['autor-'+now+'@example.test']);
   const [hotel]=await conn.execute("INSERT INTO tb_hotel (nome) VALUES ('Alvo de exclusao isolado')");
   const id=randomUUID();
   await q(`INSERT INTO tb_log_hotel (id_hotel,id_usuario,actor_id,actor_id_original,subject_id,subject_id_original,entidade_id_original,event_id,evento,resultado,origem,ocorrido_em)
     VALUES (?,?,?,?,?,?,?,?,'HOTEL_CADASTRADO','SUCESSO','API',UTC_TIMESTAMP(6))`,[hotel.insertId,user.insertId,user.insertId,user.insertId,user.insertId,user.insertId,hotel.insertId,id]);
   await q('DELETE FROM tb_hotel WHERE id_hotel=?',[hotel.insertId]);await q('DELETE FROM tb_usuario WHERE id_usuario=?',[user.insertId]);
   const [row]=await q('SELECT * FROM tb_log_hotel WHERE event_id=?',[id]);
   for(const key of ['id_hotel','id_usuario','actor_id','subject_id'])assert.equal(row[key],null);
   assert.equal(String(row.entidade_id_original),String(hotel.insertId));assert.equal(String(row.actor_id_original),String(user.insertId));assert.equal(String(row.subject_id_original),String(user.insertId));
 });
 await test('UUID duplicado e vínculo de legado duplicado são recusados pelo MySQL',async()=>{
   const id=randomUUID();
   await q("INSERT INTO tb_log_guia (event_id,legacy_source,legacy_id_log) VALUES (?,'tb_log',999)",[id]);
   await assert.rejects(q('INSERT INTO tb_log_guia (event_id) VALUES (?)',[id]),e=>e.code==='ER_DUP_ENTRY');
   await assert.rejects(q("INSERT INTO tb_log_guia (event_id,legacy_source,legacy_id_log) VALUES (?,'tb_log',999)",[randomUUID()]),e=>e.code==='ER_DUP_ENTRY');
 });
 await test('Nenhuma FK de auditoria usa RESTRICT ou CASCADE após migrar',async()=>{
   const rules=await q("SELECT TABLE_NAME AS t,DELETE_RULE AS rule FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND (TABLE_NAME='tb_log' OR LEFT(TABLE_NAME,7)='tb_log_')");
   assert.ok(rules.length>=40);for(const r of rules)assert.equal(r.rule,'SET NULL',r.t);return {foreignKeys:rules.length};
 });
 await test('Aplicação antiga continua inserindo tb_log sem novas colunas',async()=>{
   await q("INSERT INTO tb_log (acao,resultado,motivo) VALUES ('LEGACY_COMPAT','SUCESSO','Evento controlado de compatibilidade')");
   const [row]=await q("SELECT event_id FROM tb_log WHERE acao='LEGACY_COMPAT'");assert.match(row.event_id,/^[0-9a-f-]{36}$/i);
 });
 await test('Reexecução é idempotente e retoma FK ausente após interrupção de DDL',async()=>{
   const [[count]]=await conn.query('SELECT COUNT(*) AS n FROM tb_log_hotel');
   await q('ALTER TABLE tb_log_hotel DROP FOREIGN KEY fk_log_hotel');
   await migration(conn);
   const [rule]=await q("SELECT DELETE_RULE AS r FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='tb_log_hotel' AND CONSTRAINT_NAME='fk_log_hotel'");assert.equal(rule.r,'SET NULL');
   assert.equal((await q('SELECT COUNT(*) AS n FROM tb_log_hotel'))[0].n,count.n);
 });
 conn.auditSchema=fresh;
 await test('Schema novo inicializa com seed e migração repetida',async()=>{
   await q(schema(fs.readFileSync(path.join(root,'database/01_schema.sql'),'utf8')));
   await q(schema(fs.readFileSync(path.join(root,'database/02_seed.sql'),'utf8')));
   await migration(conn);
   const [tables]=await q("SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema=DATABASE()");assert.equal(Number(tables.total),48);
   return {tables:tables.total};
 });
})().catch(e=>{results.push({name:'Preparacao',status:'FAIL',error:e.sqlMessage||e.code||e.message});console.error(e.sqlMessage||e.code||e.message);})
.finally(async()=>{if(conn)await conn.end();const report={checkedAt:new Date().toISOString(),localOnly:true,port:Number(port),upgrade,fresh,results,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length};fs.writeFileSync(path.join(__dirname,'evidencias/L1-schema'+reportSuffix+'.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failed:report.failed}));if(report.failed)process.exitCode=1;});
