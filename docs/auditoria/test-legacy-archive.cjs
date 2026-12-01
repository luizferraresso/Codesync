'use strict';
// Somente fixtures locais. Nunca aponta para RDS e não altera arquivos legados existentes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),mysql=req('mysql2/promise');
const schema='hospedja_archive_'+Date.now(),user='archive_'+schema.slice(-8);
Object.assign(process.env,{NODE_ENV:'test',DB_HOST:'127.0.0.1',DB_PORT:'3309',DB_NAME:schema,DB_USER:user,DB_PASSWORD:'ArchiveFicticio#2026',
  DB_SSL_CA_PATH:'',JWT_SECRET:'ARQUIVO_FICTICIO_LOCAL_mais_de_32_caracteres',BCRYPT_ROUNDS:'10',LOG_LEVEL:'error',LOG_FILE:''});
let db,pool;const results=[];
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(error){results.push({name,status:'FAIL',error:error.message});}console.log(results.at(-1).status+': '+name);}
(async()=>{
  db=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:'RevisaoLocalRoot#2026',multipleStatements:true,dateStrings:true});
  for(const file of ['database/01_schema.sql','database/02_seed.sql'])await db.query(fs.readFileSync(path.join(root,file),'utf8').replace(/^\uFEFF/,'')
    .replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g,'CREATE DATABASE IF NOT EXISTS '+schema).replace(/USE hospedja;/g,'USE '+schema+';'));
  const sentinel='CPF 52998224725 senha token JWT conteudo integral ficticio';
  for(let i=0;i<5;i++)await db.execute(`INSERT INTO tb_log (acao,operacao,entidade,resultado,motivo,detalhes,data_hora,ocorrido_em)
    VALUES (?,?,?,?,?,JSON_OBJECT('senha',?),'2001-01-02 03:04:05','2001-01-02 03:04:05')`,
    [i===0?'AUTENTICACAO':sentinel,'POST',i===0?'AUTH':sentinel,i===0?'NEGADO':'FALHA',sentinel,sentinel]);
  await db.query(`CREATE USER '${user}'@'%' IDENTIFIED BY 'ArchiveFicticio#2026'`);
  await db.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON \`${schema.replace(/_/g,'\\_')}\`.* TO '${user}'@'%'`);
  pool=req('./src/config/database');const transition=req('./src/services/audit-transition.service');
  await transition.run();await transition.markCutover();await transition.run();
  const grants=await req('./scripts/prepare-audit-readonly').prepare(pool);await db.query(grants);await pool.end();
  // Reabrir a aplicação com os privilégios efetivamente atualizados.
  for(const key of Object.keys(require.cache))if(key.startsWith(path.join(root,'src')+path.sep))delete require.cache[key];
  pool=req('./src/config/database');
  await req('./src/services/audit-transition.service').confirmReadonly();
  const service=req('./src/services/legacy-audit-query.service'),request=req('supertest'),app=req('./src/app'),{signToken}=req('./src/utils/security');
  const admin={id_usuario:'2',tipo_usuario:'ADMIN'},headers=u=>({Authorization:'Bearer '+signToken(u)});
  const url='/api/v1/admin/logs/legacy',list=(u,query={})=>request(app).get(url).set(u?headers(u):{}).query(query);
  const [[{total}]]=await db.query('SELECT COUNT(*) AS total FROM tb_log');
  const fingerprint=async()=>{const [rows]=await db.query('SELECT * FROM tb_log ORDER BY id_log');return createHash('sha256').update(JSON.stringify(rows)).digest('hex');};
  const before=await fingerprint();
  await test('Arquivo completo inclui todos os IDs, inclusive antigos e não mapeados, sem duplicar',async()=>{
    const seen=[];let cursor;
    for(let i=0;i<100;i++){const r=await list(admin,{limit:2,...(cursor?{cursor}:{})});assert.equal(r.status,200,JSON.stringify(r.body));
      assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.body.data.summary.total,Number(total));
      seen.push(...r.body.data.items.map(row=>row.legacyId));cursor=r.body.data.nextCursor;if(!cursor)break;}
    assert.equal(seen.length,Number(total));assert.equal(new Set(seen).size,Number(total));
  });
  await test('Anônimo, CLIENTE, GUIA, gestor e SAC não leem lista nem detalhe',async()=>{
    assert.equal((await list(null)).status,401);
    for(const [id,role]of [['1','CLIENTE'],['3','GESTOR_HOSPEDAGEM'],['4','GUIA'],['5','OPERADOR_SAC']]){
      const u={id_usuario:id,tipo_usuario:role};assert.equal((await list(u)).status,403);
      assert.equal((await request(app).get(url+'/1').set(headers(u))).status,403);}
  });
  await test('Resumo reconcilia total = classificados + não mapeados + pendentes',async()=>{
    const {summary}=await service.list(admin,{});assert.equal(summary.total,summary.classified+summary.unmapped+summary.pending);assert.ok(summary.unmapped>=4);assert.equal(summary.readonly,true);
  });
  await test('Filtros por ID, classificação, resultado, autor e período são parametrizados',async()=>{
    const r=await list(admin,{classification:'NAO_MAPEADO',result:'FALHA',from:'2001-01-01T00:00:00Z',to:'2001-01-31T00:00:00Z'});
    assert.equal(r.status,200);assert.equal(r.body.data.items.length,4);
    const id=r.body.data.items[0].legacyId,one=await list(admin,{id});assert.equal(one.body.data.items.length,1);
    assert.equal((await list(admin,{userId:'99999'})).body.data.items.length,0);
  });
  await test('Detalhe mantém identidade e não expõe campos livres contaminados',async()=>{
    const page=await service.list(admin,{classification:'NAO_MAPEADO'}),id=page.items[0].legacyId;
    const r=await request(app).get(url+'/'+id).set(headers(admin));assert.equal(r.status,200);assert.equal(r.body.data.id,'LEGADO:'+id);
    assert.doesNotMatch(JSON.stringify(r.body),/52998224725|conteudo integral ficticio/);
    assert.equal(r.body.data.event,null);assert.equal(r.body.data.originalEntity,null);
    assert.equal((await request(app).get(url+'/999999').set(headers(admin))).status,404);
  });
  await test('Cursor adulterado, outro usuário e filtros SQL são rejeitados',async()=>{
    const first=await list(admin,{limit:1}),cursor=first.body.data.nextCursor;assert.ok(cursor);
    for(const query of [{cursor:cursor+'x'},{cursor,result:'FALHA'},{id:'1 OR 1=1'},{table:'tb_usuario'},{from:'2026-12-01T00:00:00Z'}])assert.equal((await list(admin,query)).status,422);
    await assert.rejects(service.list({...admin,id_usuario:'999'},{cursor}),error=>error.status===422);
  });
  await test('Consultas preservam byte a byte o arquivo e a aplicação continua sem escrita',async()=>{
    assert.equal(await fingerprint(),before);
    await assert.rejects(pool.query("UPDATE tb_log SET acao=acao WHERE id_log=0"),error=>error.code==='ER_TABLEACCESS_DENIED_ERROR');
  });
})().catch(error=>{results.push({name:'Preparação',status:'FAIL',error:error.message});console.error('ARCHIVE_SETUP_FAILED');})
.finally(async()=>{if(pool)await pool.end();if(db)await db.end();
  fs.writeFileSync(path.join(__dirname,'evidencias/arquivo-legado-mysql.json'),JSON.stringify({schema,productionChanged:false,passed:results.filter(r=>r.status==='PASS').length,
    failed:results.filter(r=>r.status==='FAIL').length,results},null,2)+'\n');if(results.some(r=>r.status==='FAIL'))process.exitCode=1;});
