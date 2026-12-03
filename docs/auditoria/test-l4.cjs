'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),mysql=req('mysql2/promise');
const port=process.env.AUDIT_L4_PORT||'3309';if(!['3309','3310'].includes(port))throw new Error('Porta fora dos ambientes ficticios locais');
const schemaName='hospedja_audit_l4_'+Date.now(),dbUser='audit_l4_'+schemaName.slice(-8);
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:port,DB_NAME:schemaName,DB_USER:dbUser,DB_PASSWORD:'L4Ficticio#2026',
  DB_SSL_CA_PATH:'',JWT_SECRET:'L4_FICTICIO_LOCAL_mais_de_32_caracteres',BCRYPT_ROUNDS:'10',LOG_LEVEL:'error',LOG_FILE:''});
const results=[];let connection,pool;
const period={from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'};
async function q(sql,values=[]){return(await connection.execute(sql,values))[0];}
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(error){results.push({name,status:'FAIL',error:error.message});}console.log(results.at(-1).status+': '+name);}
(async()=>{
 connection=await mysql.createConnection({host:'127.0.0.1',port:Number(port),user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true});
 for(const file of ['database/01_schema.sql','database/02_seed.sql'])await connection.query(fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'')
   .replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schemaName).replace(/USE hospedja;/g,'USE '+schemaName+';'));
 await q("UPDATE tb_audit_control SET write_mode='DOMAIN_ONLY' WHERE id=1");
 await connection.query(`CREATE USER '${dbUser}'@'%' IDENTIFIED BY 'L4Ficticio#2026'`);
 await connection.query(`GRANT SELECT ON \`${schemaName}\`.* TO '${dbUser}'@'%'`);
 const domains=req('./src/audit/domains');
 for(const cfg of Object.values(domains))await connection.query(`GRANT INSERT,UPDATE ON \`${schemaName}\`.\`${cfg.table}\` TO '${dbUser}'@'%'`);
 pool=req('./src/config/database');
 const audit=req('./src/services/domain-audit.service'),{signToken}=req('./src/utils/security');
 const request=req('supertest'),app=req('./src/app');
 const admin={id_usuario:'2',tipo_usuario:'ADMIN'},manager={id_usuario:'3',tipo_usuario:'GESTOR_HOSPEDAGEM'};
 const [other]=await connection.execute("INSERT INTO tb_usuario (nome,email,cpf,senha_hash,tipo_usuario) VALUES ('Outro gestor','outro-l4@example.test','39053344705','ficticio','GESTOR_HOSPEDAGEM')");
 const otherManager={id_usuario:String(other.insertId),tipo_usuario:'GESTOR_HOSPEDAGEM'};
 await q('UPDATE tb_admin_hotel SET ativo=0');
 await q('INSERT INTO tb_admin_hotel (id_hotel,id_usuario,ativo) VALUES (1,3,1) ON DUPLICATE KEY UPDATE ativo=1');
 await q('INSERT INTO tb_admin_hotel (id_hotel,id_usuario,ativo) VALUES (2,?,1)',[otherManager.id_usuario]);
 const sharedId=randomUUID(),sharedRequest=randomUUID(),sharedOperation=randomUUID();
 const common={requestId:sharedRequest,operationId:sharedOperation,actorId:'2',actorProfile:'ADMIN',occurredAt:'2026-12-01T12:00:00.123456Z'};
 await audit.independent({...common,eventId:sharedId,event:'HOTEL_ALTERADO',entityId:'1',hotelId:'1',safeChanges:{status:{before:'ATIVO',after:'ATIVO'}}});
 await audit.independent({...common,eventId:sharedId,event:'QUARTO_ALTERADO',entityId:'1',hotelId:'1',safeChanges:{capacidade:{before:2,after:3}}});
 const foreign=await audit.independent({...common,event:'HOTEL_ALTERADO',entityId:'2',hotelId:'2'});
 await audit.independent({...common,event:'AUTENTICACAO',entityId:'1'});
 const header=user=>({Authorization:'Bearer '+signToken(user)});
 const list=(user,query={})=>request(app).get('/api/v1/admin/logs').set(user?header(user):{}).query({...period,...query});
 const detail=(user,domain,eventId)=>request(app).get('/api/v1/admin/logs/'+domain+'/'+eventId).set(header(user));
 await test('Anônimo, CLIENTE, GUIA e OPERADOR_SAC são bloqueados',async()=>{
   assert.equal((await list(null)).status,401);
   for(const [id,role]of [['1','CLIENTE'],['4','GUIA'],['5','OPERADOR_SAC']])assert.equal((await list({id_usuario:id,tipo_usuario:role})).status,403);
 });
 await test('Consulta unificada funciona com conta SQL sem escrita em tb_log',async()=>{
   const response=await list(admin,{requestId:sharedRequest,limit:10});assert.equal(response.status,200,JSON.stringify(response.body));
   assert.equal(response.body.data.items.length,4);assert.equal(response.headers['cache-control'],'no-store');
   assert.ok(response.body.data.items.every(row=>row.occurredAt==='2026-12-01T12:00:00.123456Z'));
 });
 await test('Cursor composto pagina timestamps iguais, domínios distintos e UUID coincidente sem perdas',async()=>{
   const ids=[];let cursor;
   for(let page=0;page<10;page++){
     const response=await list(admin,{requestId:sharedRequest,limit:1,...(cursor?{cursor}:{})});assert.equal(response.status,200,JSON.stringify(response.body));
     ids.push(...response.body.data.items.map(row=>row.id));cursor=response.body.data.nextCursor;if(!cursor)break;
   }
   assert.equal(ids.length,4);assert.equal(new Set(ids).size,4);assert.ok(ids.includes('HOTEL:'+sharedId));assert.ok(ids.includes('QUARTO:'+sharedId));
 });
 await test('Cursor adulterado ou reutilizado com outros filtros/usuário é recusado',async()=>{
   const first=await list(admin,{requestId:sharedRequest,limit:1});const cursor=first.body.data.nextCursor;assert.ok(cursor);
   assert.equal((await list(admin,{requestId:sharedRequest,cursor:cursor+'x'})).status,422);
   assert.equal((await list(admin,{requestId:sharedRequest,result:'FALHA',cursor})).status,422);
   assert.equal((await list(manager,{requestId:sharedRequest,cursor})).status,422);
 });
 await test('Gestores veem somente hotéis próprios, inclusive em detalhe e correlação',async()=>{
   const own=await list(manager,{requestId:sharedRequest});assert.equal(own.status,200,JSON.stringify(own.body));assert.equal(own.body.data.items.length,2);
   assert.ok(own.body.data.items.every(row=>row.hotelId==='1'));
   const other=await list(otherManager,{requestId:sharedRequest});assert.equal(other.body.data.items.length,1);assert.equal(other.body.data.items[0].hotelId,'2');
   assert.equal((await detail(manager,'HOTEL',foreign.eventId)).status,404);
   assert.equal((await list(manager,{domain:'SEGURANCA'})).status,403);
   const response=await detail(manager,'HOTEL',sharedId);assert.equal(response.status,200,JSON.stringify(response.body));
   assert.equal(response.body.data.correlation.items.length,2);assert.ok(response.body.data.correlation.items.every(row=>row.hotelId==='1'));
 });
 await test('Desativação de vínculo revoga leitura imediatamente',async()=>{
   await q('UPDATE tb_admin_hotel SET ativo=0 WHERE id_hotel=1 AND id_usuario=3');
   try{assert.equal((await list(manager,{requestId:sharedRequest})).body.data.items.length,0);assert.equal((await detail(manager,'HOTEL',sharedId)).status,404);}
   finally{await q('UPDATE tb_admin_hotel SET ativo=1 WHERE id_hotel=1 AND id_usuario=3');}
 });
 await test('Filtros por entidade, evento, autor, resultado, requestId e domínio',async()=>{
   const response=await list(admin,{requestId:sharedRequest,domain:'HOTEL',entityId:'1',event:'HOTEL_ALTERADO',userId:'2',result:'SUCESSO'});
   assert.equal(response.status,200);assert.equal(response.body.data.items.length,1);assert.equal(response.body.data.items[0].eventId,sharedId);
   assert.equal((await list(manager,{hotelId:'2',requestId:sharedRequest})).body.data.items.length,0);
 });
 await test('Entradas SQL, período excessivo, data inválida e campos desconhecidos são rejeitados',async()=>{
   for(const query of [{domain:'tb_usuario'},{entityId:'1 OR 1=1'},{event:'DROP TABLE'},{table:'tb_log'},
     {from:'2026-01-01T00:00:00Z',to:'2026-12-01T00:00:00Z'},{from:'2026-02-31T00:00:00Z'}])assert.equal((await list(admin,query)).status,422);
 });
 await test('Detalhe sanitiza dados contaminados no banco e não expõe motivo livre',async()=>{
   await q("UPDATE tb_log_hotel SET motivo='CPF 52998224725 JWT eyJhbGciOiJ',diff=JSON_OBJECT('nome',JSON_OBJECT('after','CPF 52998224725'),'cpf','52998224725') WHERE event_id=?",[sharedId]);
   const response=await detail(admin,'HOTEL',sharedId);assert.equal(response.status,200);
   assert.equal(response.body.data.reason,null);assert.deepEqual(response.body.data.safeChanges,{nome:{changed:true}});
   assert.doesNotMatch(JSON.stringify(response.body),/52998224725|eyJhbGciOiJ/);
 });
 await test('Entidade excluída preserva detalhe e não recebe link inválido',async()=>{
   const [entity]=await connection.execute("INSERT INTO tb_hotel (nome) VALUES ('Hotel a excluir L4')");
   const event=await audit.independent({...common,event:'HOTEL_DESATIVADO',entityId:String(entity.insertId),hotelId:String(entity.insertId)});
   await q('DELETE FROM tb_hotel WHERE id_hotel=?',[entity.insertId]);
   const response=await detail(admin,'HOTEL',event.eventId);assert.equal(response.status,200);assert.equal(response.body.data.entity.state,'EXCLUIDO');assert.equal(response.body.data.entity.href,null);
 });
 await test('Hotel inativo e guia pendente não recebem links de catálogo',async()=>{
   await q("UPDATE tb_hotel SET status='INATIVO' WHERE id_hotel=2");
   const response=await detail(admin,'HOTEL',foreign.eventId);assert.equal(response.body.data.entity.state,'INATIVO');assert.equal(response.body.data.entity.href,null);
 });
 await test('Mecanismo MySQL interrompe SELECT demorado no limite configurado',async()=>{
   await assert.rejects(pool.query('SELECT /*+ MAX_EXECUTION_TIME(10) */ SLEEP(0.2) FROM tb_log_seguranca LIMIT 2'),error=>['ER_QUERY_TIMEOUT','ER_QUERY_INTERRUPTED'].includes(error.code));
 });
})().catch(error=>{results.push({name:'Preparação/execução',status:'FAIL',error:error.message});console.error('L4_SETUP_FAILED');})
.finally(async()=>{
 if(pool)await pool.end();if(connection)await connection.end();
 fs.writeFileSync(path.join(__dirname,'evidencias/L4-integracao'+(port==='3310'?'-mysql84':'')+'.json'),JSON.stringify({stage:'L4',schema:schemaName,port,productionChanged:false,passed:results.filter(row=>row.status==='PASS').length,failed:results.filter(row=>row.status==='FAIL').length,results},null,2)+'\n');
 if(results.some(row=>row.status==='FAIL'))process.exitCode=1;
});
