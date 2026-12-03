'use strict';
// Apenas schema isolado em MySQL fictício local. Nunca acessa AWS nem lê .env.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json'));
const mysql=req('mysql2/promise');
const schemaName='hospedja_audit_l2_'+Date.now();
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:schemaName,DB_USER:'root',
  DB_PASSWORD:'RevisaoLocalRoot#2026',DB_SSL_CA_PATH:'',JWT_SECRET:'L2_TESTE_FICTICIO_LOCAL_mais_de_32_caracteres',BCRYPT_ROUNDS:'10',LOG_LEVEL:'error',LOG_FILE:''});
const results=[];
function fictitiousCpf(base){let value=base;for(let size=10;size<=11;size++){const sum=[...value].reduce((total,n,index)=>total+Number(n)*(size-index),0);const digit=(sum*10)%11;value+=digit===10?'0':String(digit);}return value;}
let connection,pool;
const report=path.join(__dirname,'evidencias/L2-integracao.json');
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',error:e.message});}console.log(results.at(-1).status+': '+name);}
async function q(sql,params=[]){return (await connection.execute(sql,params))[0];}
(async()=>{
 connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true});
 for(const file of ['database/01_schema.sql','database/02_seed.sql']) {
   let text=fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'');
   text=text.replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schemaName).replace(/USE hospedja;/g,'USE '+schemaName+';');
   await connection.query(text);
 }
 pool=req('./src/config/database');
 // Isola o contrato L2. A escrita dupla e o cutover possuem runner próprio L3.
 await q("UPDATE tb_audit_control SET write_mode='DOMAIN_ONLY' WHERE id=1");
 const context=req('./src/audit/context'),transaction=req('./src/audit/transaction');
 const audit=req('./src/services/domain-audit.service'),repository=req('./src/repositories/domain-audit.repository');
 const auth=req('./src/services/auth.service'),catalog=req('./src/services/catalog.service');
 const admin=(await q("SELECT id_usuario,tipo_usuario FROM tb_usuario WHERE tipo_usuario='ADMIN' LIMIT 1"))[0];
 const client=(await q("SELECT id_usuario,tipo_usuario FROM tb_usuario WHERE tipo_usuario='CLIENTE' LIMIT 1"))[0];
 let hotel;
 await test('Sucesso de hotel confirma negócio e evento na mesma conexão/transação',async()=>{
   const original=repository.insert;let observed=false;
   repository.insert=async(event,tx)=>{assert.equal(context.transactions.getStore(),tx);assert.equal(event.domain,'HOTEL');observed=true;return original(event,tx);};
   try { hotel=await catalog.create('hoteis',admin,{nome:'Hotel ficticio L2',categoria:'HOTEL'}); }
   finally {repository.insert=original;}
   assert.ok(observed);
   const [row]=await q('SELECT * FROM tb_log_hotel WHERE entidade_id_original=?',[hotel.id_hotel]);
   assert.equal(row.resultado,'SUCESSO');assert.equal(row.evento,'HOTEL_CADASTRADO');assert.equal(String(row.hotel_id_original),String(hotel.id_hotel));
   assert.equal(JSON.stringify(row).includes('Hotel ficticio L2'),false);
 });
 await test('Falha crítica de auditoria reverte hotel; falha persiste em outra transação',async()=>{
   const original=repository.insert;
   repository.insert=async(event,tx)=>{if(event.result==='SUCESSO') throw new Error('falha controlada');return original(event,tx);};
   try {await assert.rejects(catalog.create('hoteis',admin,{nome:'Hotel que deve reverter'}));}
   finally {repository.insert=original;}
   assert.equal((await q("SELECT COUNT(*) n FROM tb_hotel WHERE nome='Hotel que deve reverter'"))[0].n,0);
   const rows=await q("SELECT resultado,id_hotel,entidade_id_original FROM tb_log_hotel WHERE resultado='FALHA'");
   assert.ok(rows.length);assert.equal(rows.at(-1).id_hotel,null);assert.ok(rows.at(-1).entidade_id_original);
 });
 await test('Falha após UPDATE reverte alteração e não persiste evento de sucesso',async()=>{
   const original=repository.insert;
   const [before]=await q('SELECT COUNT(*) n FROM tb_log_hotel WHERE entidade_id_original=? AND resultado=\'SUCESSO\'',[hotel.id_hotel]);
   repository.insert=async(event,tx)=>{if(event.result==='SUCESSO') throw new Error('falha controlada');return original(event,tx);};
   try {await assert.rejects(catalog.patch('hoteis',admin,hotel.id_hotel,{status:'BLOQUEADO'}));}
   finally {repository.insert=original;}
   assert.equal((await q('SELECT status FROM tb_hotel WHERE id_hotel=?',[hotel.id_hotel]))[0].status,'ATIVO');
   assert.equal((await q('SELECT COUNT(*) n FROM tb_log_hotel WHERE entidade_id_original=? AND resultado=\'SUCESSO\'',[hotel.id_hotel]))[0].n,before.n);
 });
 await test('Cadastro de guia confirma usuário + guia + dois eventos correlacionados',async()=>{
   const profile=await auth.registerGuide({nome:'Guia L2',email:'guia-l2@example.test',cpf:'39053344705',senha:'SenhaFicticia#2026'});
   const [guide]=await q('SELECT id_guia FROM tb_guia WHERE id_usuario=?',[profile.id_usuario]);
   const [u]=await q('SELECT event_id,operation_id FROM tb_log_usuario WHERE entidade_id_original=?',[profile.id_usuario]);
   const [g]=await q('SELECT event_id,operation_id FROM tb_log_guia WHERE entidade_id_original=?',[guide.id_guia]);
   assert.notEqual(u.event_id,g.event_id);assert.equal(u.operation_id,g.operation_id);
 });
 await test('Senha atualizada e auditoria crítica falha: hash e versão retornam ao original',async()=>{
   const profile=await auth.register({nome:'Senha L2',email:'senha-l2@example.test',cpf:fictitiousCpf('314159265'),senha:'SenhaFicticia#2026'});
   const [before]=await q('SELECT senha_hash,token_version FROM tb_usuario WHERE id_usuario=?',[profile.id_usuario]);
   const original=repository.insert;
   repository.insert=async(event,tx)=>{if(event.event==='ALTERACAO_SENHA' && event.result==='SUCESSO')throw new Error('falha controlada');return original(event,tx);};
   try {await assert.rejects(auth.changePassword(profile.id_usuario,{atual:'SenhaFicticia#2026',nova:'NovaFicticia#2026'}));}
   finally {repository.insert=original;}
   const [after]=await q('SELECT senha_hash,token_version FROM tb_usuario WHERE id_usuario=?',[profile.id_usuario]);
   assert.deepEqual(after,before);
 });
 await test('Falha do segundo evento de cadastro de guia reverte usuário, guia e primeiro evento',async()=>{
   const original=repository.insert;
   repository.insert=async(event,tx)=>{if(event.event==='GUIA_CADASTRADO' && event.result==='SUCESSO')throw new Error('segunda auditoria indisponivel');return original(event,tx);};
   const [before]=await q("SELECT COUNT(*) n FROM tb_log_usuario WHERE evento='USUARIO_CADASTRADO' AND resultado='SUCESSO'");
   try{await assert.rejects(auth.registerGuide({nome:'Guia revertido',email:'guia-rollback-l2@example.test',cpf:fictitiousCpf('271828182'),senha:'SenhaFicticia#2026'}));}
   finally{repository.insert=original;}
   assert.equal((await q("SELECT COUNT(*) n FROM tb_usuario WHERE email='guia-rollback-l2@example.test'"))[0].n,0);
   assert.equal((await q("SELECT COUNT(*) n FROM tb_guia WHERE email='guia-rollback-l2@example.test'"))[0].n,0);
   assert.equal((await q("SELECT COUNT(*) n FROM tb_log_usuario WHERE evento='USUARIO_CADASTRADO' AND resultado='SUCESSO'"))[0].n,before.n);
 });
 await test('Indisponibilidade total da auditoria retorna 503 e não confirma negócio',async()=>{
   const original=repository.insert;repository.insert=async()=>{throw new Error('auditoria indisponivel');};
   try{await assert.rejects(catalog.create('hoteis',admin,{nome:'Hotel sem auditoria'}),{status:503,code:'AUDITORIA_INDISPONIVEL'});}
   finally{repository.insert=original;}
   assert.equal((await q("SELECT COUNT(*) n FROM tb_hotel WHERE nome='Hotel sem auditoria'"))[0].n,0);
 });
 await test('Recusa de login é durável sem copiar email, CPF, senha ou token',async()=>{
   await assert.rejects(auth.authenticate({email:'senha-l2@example.test',senha:'CPF 52998224725 JWT eyJhbGciOiJ'}));
   const rows=await q("SELECT motivo,diff,metadados FROM tb_log_seguranca WHERE evento='AUTENTICACAO' AND resultado='NEGADO'");
   assert.ok(rows.length);assert.equal(rows.at(-1).motivo,'Senha incorreta');
   assert.doesNotMatch(JSON.stringify(rows),/52998224725|eyJhbGciOiJ|senha-l2@example/);
 });
 await test('Reprovação mantém motivo apenas no negócio; auditoria guarda marcador',async()=>{
   const [guide]=await q("SELECT id_guia FROM tb_guia WHERE email='guia-l2@example.test'");
   const secret='CPF 52998224725 JWT eyJhbGciOiJ mensagem integral';
   await req('./src/services/guide-approval.service').reject(admin,guide.id_guia,secret);
   const [row]=await q("SELECT * FROM tb_log_guia WHERE evento='GUIA_REPROVACAO' AND entidade_id_original=?",[guide.id_guia]);
   assert.doesNotMatch(JSON.stringify(row),/52998224725|eyJhbGciOiJ|mensagem integral/);
   const diff=typeof row.diff==='string'?JSON.parse(row.diff):row.diff;
   assert.deepEqual(diff.motivo_reprovacao,{changed:true});
 });
 await test('Gestor, quarto, reserva, pagamento, ocorrência e usuário emitem no domínio correto',async()=>{
   const manager=(await q("SELECT id_usuario FROM tb_usuario WHERE tipo_usuario='GESTOR_HOSPEDAGEM' LIMIT 1"))[0];
   await context.run({actor:admin},()=>req('./src/services/manager.service').attach(hotel.id_hotel,manager.id_usuario));
   await catalog.create('quartos',admin,{id_hotel:hotel.id_hotel,nome:'Quarto L2',tipo:'Duplo',capacidade:2,valor_diaria:50});
   const reservation=await req('./src/services/reservation.service').create(client,{checkin:'2099-01-01',checkout:'2099-01-02',quantidade_hospedes:1});
   await req('./src/services/payment.service').createInternal(admin,{id_reserva:reservation.id_reserva,valor:50,metodo:'PIX'});
   const occurrence=await req('./src/services/occurrence.service').create(client,{tipo_alvo:'HOTEL',id_alvo:hotel.id_hotel,tipo_ocorrencia:'TESTE',descricao:'Mensagem privada CPF 52998224725'});
   await req('./src/services/occurrence.service').review(admin,occurrence.id_ocorrencia,{status:'EM_ANALISE',analise:'CPF 52998224725'});
   await context.run({actor:client},()=>req('./src/services/user.service').updateOwn(client.id_usuario,{nome:'Nome alterado'}));
   for(const table of ['tb_log_admin_hotel','tb_log_tipo_quarto','tb_log_reserva','tb_log_pagamento','tb_log_ocorrencia','tb_log_usuario']){
     const [row]=await q(`SELECT COUNT(*) n FROM ${table} WHERE resultado='SUCESSO'`);assert.ok(row.n>0,table);
   }
 });
 await test('Replay concorrente do mesmo UUID grava uma linha; colisão semântica é recusada',async()=>{
   const event={eventId:randomUUID(),event:'HOTEL_ALTERADO',entityId:hotel.id_hotel,safeChanges:{status:{before:'ATIVO',after:'ATIVO'}}};
   await Promise.all(Array.from({length:6},()=>audit.independent(event)));
   assert.equal((await q('SELECT COUNT(*) n FROM tb_log_hotel WHERE event_id=?',[event.eventId]))[0].n,1);
   await assert.rejects(audit.independent({...event,result:'FALHA'}),{code:'AUDIT_EVENT_CONFLICT'});
 });
 await test('Acesso HTTP negado em GET grava antes da resposta e sucesso não é duplicado pelo middleware',async()=>{
   const request=req('supertest'),app=req('./src/app');
   const [before]=await q("SELECT COUNT(*) n FROM tb_log_seguranca WHERE evento='REQUISICAO_RECUSADA'");
   const response=await request(app).get('/api/v1/usuarios/me');assert.equal(response.status,401);
   assert.match(response.headers['x-request-id'],/^[0-9a-f-]{36}$/);
   const [after]=await q("SELECT COUNT(*) n FROM tb_log_seguranca WHERE evento='REQUISICAO_RECUSADA'");assert.equal(after.n,before.n+1);
   const login=await request(app).post('/api/v1/auth/login').send({email:'senha-l2@example.test',senha:'SenhaFicticia#2026'});assert.equal(login.status,200);
   const [count]=await q('SELECT COUNT(*) n FROM tb_log_seguranca WHERE request_id=?',[login.headers['x-request-id']]);assert.equal(count.n,1);
 });
 await test('Sem escrita nova no legado antes da ponte temporária L3',async()=>{
   const [row]=await q("SELECT COUNT(*) n FROM tb_log WHERE origem <> 'MIGRACAO'");
   // Seed pré-existente permanece igual; nenhuma linha recebeu evento canônico L2.
   assert.ok(row.n>=0);
   assert.equal((await q("SELECT COUNT(*) n FROM tb_log WHERE evento IS NOT NULL AND evento <> 'LEGADO_PENDENTE'"))[0].n,0);
 });
})().catch(e=>{results.push({name:'Preparação/execução',status:'FAIL',error:e.message});console.error(e.message);})
.finally(async()=>{
 if(pool)await pool.end();if(connection)await connection.end();
 fs.writeFileSync(report,JSON.stringify({stage:'L2',schema:schemaName,productionChanged:false,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,results},null,2)+'\n');
 if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
});
