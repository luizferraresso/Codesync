'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),{randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),mysql=req('mysql2/promise');
const demo=JSON.parse(fs.readFileSync(path.join(__dirname,'evidencias/L6-demo.json'),'utf8'));
if(!/^hospedja_audit_l6_\d+$/.test(demo.schema))throw new Error('Schema local invalido');
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:demo.schema,DB_USER:demo.user,DB_PASSWORD:'L6Ficticio#2026',
 DB_SSL_CA_PATH:'',JWT_SECRET:'L6_FICTICIO_LOCAL_mais_de_32_caracteres',LOG_LEVEL:'error',LOG_FILE:'',BCRYPT_ROUNDS:'10'});
const results=[];let connection,pool,saved;
async function q(sql,values=[]){return(await connection.execute(sql,values))[0];}
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(error){results.push({name,status:'FAIL',error:error.message});}console.log(results.at(-1).status+': '+name);}
(async()=>{
 connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',database:demo.schema,dateStrings:true});
 pool=req('./src/config/database');const audit=req('./src/services/domain-audit.service'),catalog=req('./src/services/catalog.service'),context=req('./src/audit/context');
 await test('Evento nativo preserva snapshots ao excluir entidade e autor reais da fixture',async()=>{
   const [actor]=await connection.execute("INSERT INTO tb_usuario (nome,email,cpf,senha_hash,tipo_usuario) VALUES ('Autor ficticio L6','autor-edge-l6@example.test','39053344705','ficticio','ADMIN')");
   const hotel=await catalog.create('hoteis',{id_usuario:String(actor.insertId),tipo_usuario:'ADMIN'},{nome:'Hotel exclusao L6'});
   [saved]=await q('SELECT * FROM tb_log_hotel WHERE entidade_id_original=?',[hotel.id_hotel]);
   await q('DELETE FROM tb_hotel WHERE id_hotel=?',[hotel.id_hotel]);await q('DELETE FROM tb_usuario WHERE id_usuario=?',[actor.insertId]);
   const [row]=await q('SELECT * FROM tb_log_hotel WHERE event_id=?',[saved.event_id]);
   assert.equal(row.id_hotel,null);assert.equal(row.id_usuario,null);assert.equal(row.actor_id,null);
   assert.equal(String(row.entidade_id_original),String(hotel.id_hotel));assert.equal(String(row.actor_id_original),String(actor.insertId));
 });
 await test('Replay nativo após exclusão não perde IDs originais nem duplica o evento',async()=>{
   await audit.independent({event:saved.evento,eventId:saved.event_id,entityId:String(saved.entidade_id_original),actorId:String(saved.actor_id_original),actorProfile:saved.actor_profile,
     hotelId:String(saved.hotel_id_original),origin:saved.origem,safeChanges:typeof saved.diff==='string'?JSON.parse(saved.diff):saved.diff});
   assert.equal((await q('SELECT COUNT(*) n FROM tb_log_hotel WHERE event_id=?',[saved.event_id]))[0].n,1);
 });
 await test('Vinte mutações concorrentes confirmam exatamente vinte sucessos sem copiar texto',async()=>{
   const operationId=randomUUID(),requestId=randomUUID(),admin={id_usuario:'2',tipo_usuario:'ADMIN'};
   await context.run({operationId,requestId,origin:'OPERADOR'},()=>Promise.all(Array.from({length:20},(_,index)=>catalog.patch('hoteis',admin,'1',{comodidades:['Ficticio '+index]}))));
   const rows=await q('SELECT event_id,diff FROM tb_log_hotel WHERE operation_id=? AND resultado=\'SUCESSO\'',[operationId]);
   assert.equal(rows.length,20);assert.equal(new Set(rows.map(row=>row.event_id)).size,20);assert.doesNotMatch(JSON.stringify(rows),/Ficticio/);
 });
 await test('Falha aninhada capturada reverte negócio e sucesso; falha independente permanece',async()=>{
   const transaction=req('./src/audit/transaction'),eventId=randomUUID();
   await assert.rejects(transaction.run(async tx=>{
     try{await transaction.run(async inner=>{
       assert.equal(inner,tx);await inner.execute('UPDATE tb_hotel SET classificacao=2 WHERE id_hotel=1');
       await audit.record({event:'HOTEL_ALTERADO',eventId,entityId:'1',actorId:'2',actorProfile:'ADMIN',hotelId:'1',safeChanges:{classificacao:{before:5,after:2}}},inner);
       throw new Error('interrupcao aninhada');
     });}catch{}
   }));
   assert.equal((await q('SELECT classificacao FROM tb_hotel WHERE id_hotel=1'))[0].classificacao,5);
   assert.equal((await q('SELECT COUNT(*) n FROM tb_log_hotel WHERE event_id=?',[eventId]))[0].n,0);
   const failure=await audit.independent({event:'HOTEL_ALTERADO',entityId:'1',result:'FALHA',reason:'ERRO_INTERNO'});
   assert.equal((await q('SELECT resultado FROM tb_log_hotel WHERE event_id=?',[failure.eventId]))[0].resultado,'FALHA');
 });
})().catch(error=>{results.push({name:'Preparação/execução',status:'FAIL',error:error.message});})
.finally(async()=>{
 if(pool)await pool.end();if(connection)await connection.end();
 fs.writeFileSync(path.join(__dirname,'evidencias/L6-edge.json'),JSON.stringify({stage:'L6',productionChanged:false,passed:results.filter(row=>row.status==='PASS').length,failed:results.filter(row=>row.status==='FAIL').length,results},null,2)+'\n');
 if(results.some(row=>row.status==='FAIL'))process.exitCode=1;
});
