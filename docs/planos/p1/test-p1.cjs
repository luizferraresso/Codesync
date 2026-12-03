'use strict';
// Execute SOMENTE no banco Docker isolado criado para testes P1, sem dados reais.
// Nao le arquivos .env nem aceita host de RDS.
if(process.env.P1_TEST_ISOLATED!=='1' || process.env.NODE_ENV!=='test' ||
  !['db','mysql-p1','127.0.0.1','localhost'].includes(process.env.DB_HOST))throw Error('P1 exige banco local isolado explicitamente autorizado');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'../../..');
const pool=require(path.join(root,'src/config/database'));
const migrate=require(path.join(root,'database/migrations/005_professional_areas'));
const repository=require(path.join(root,'src/repositories/professional.repository'));
const catalog=require(path.join(root,'src/services/catalog.service'));
const audit=require(path.join(root,'src/services/domain-audit.service'));
const {signToken}=require(path.join(root,'src/utils/security'));
const results=[];
const test=async(name,fn)=>{await fn();results.push({name,status:'PASS'});console.log('PASS '+name);};
function cpf(index){let base=String(700000000+index);const digit=s=>{let v=0;for(let i=0;i<s.length;i++)v+=Number(s[i])*(s.length+1-i);const mod=(v*10)%11;return mod===10?0:mod;};base+=digit(base);return base+digit(base);}
async function user(role,index){const [r]=await pool.execute('INSERT INTO tb_usuario (nome,email,cpf,senha_hash,tipo_usuario) VALUES (?,?,?,?,?)',['P1 Fixture',`p1-${index}@example.test`,cpf(index),'NAO_E_HASH_DE_LOGIN',role]);return{id_usuario:String(r.insertId),tipo_usuario:role,status:'ATIVO',token_version:0};}
(async()=>{
  const [[{count:identities}]]=await pool.query('SELECT COUNT(*) AS count FROM tb_usuario');
  assert.equal(Number(identities),0,'Banco de teste deve iniciar sem identidades');
  const admin=await user('ADMIN',1),managerA=await user('GESTOR_HOSPEDAGEM',2),managerB=await user('GESTOR_HOSPEDAGEM',3),guideA=await user('GUIA',4),guideB=await user('GUIA',5),client=await user('CLIENTE',6);
  const [legacy]=await pool.execute("INSERT INTO tb_hotel (nome,status) VALUES ('Fixture anterior a 005','ATIVO')");
  const legacyId=String(legacy.insertId);
  await pool.execute("INSERT INTO tb_log (acao,resultado,motivo,data_hora) VALUES ('FIXTURE_P1_LEGADO','SUCESSO','Apenas fixture local','2020-01-02 03:04:05')");
  const [legacyRows]=await pool.query("SELECT * FROM tb_log WHERE acao='FIXTURE_P1_LEGADO'");
  const legacyOriginal=JSON.stringify(legacyRows);
  const connection=await pool.getConnection();
  try{
    await test('migracao005 aditiva conserva vigencia sem inventar aprovador',async()=>{
      await migrate(connection);
      const row=await repository.find('hoteis',legacyId);
      assert.equal(row.estado_publicacao,null);assert.equal(Number(row.publicado_legado),1);
      assert.equal(row.admin_decisao_id,null);assert.equal(row.data_decisao,null);
      const [after]=await pool.query("SELECT * FROM tb_log WHERE acao='FIXTURE_P1_LEGADO'");
      assert.equal(JSON.stringify(after),legacyOriginal);
    });
    const [hotelA]=await pool.execute("INSERT INTO tb_hotel (nome,status) VALUES ('Fixture A','INATIVO')");
    const [hotelB]=await pool.execute("INSERT INTO tb_hotel (nome,status) VALUES ('Fixture B','INATIVO')");
    const a=String(hotelA.insertId),b=String(hotelB.insertId);
    await test('novos cadastros nascem rascunho sem legado e repeticao nao os publica',async()=>{
      await migrate(connection);const row=await repository.find('hoteis',a);
      assert.equal(row.estado_publicacao,'RASCUNHO');assert.equal(Number(row.publicado_legado),0);
      const rowLegacy=await repository.find('hoteis',legacyId);assert.equal(Number(rowLegacy.publicado_legado),1);
    });
    await pool.execute('INSERT INTO tb_admin_hotel (id_usuario,id_hotel,ativo) VALUES (?,?,1),(?,?,1)',[managerA.id_usuario,a,managerB.id_usuario,b]);
    const [ga]=await pool.execute("INSERT INTO tb_guia (id_usuario,nome,tipo_guia,status_aprovacao,status,valor_diaria,estado_publicacao) VALUES (?,'Guia A','INTERNO','APROVADO','ATIVO',100,'APROVADA')",[guideA.id_usuario]);
    const [gb]=await pool.execute("INSERT INTO tb_guia (id_usuario,nome,tipo_guia,status_aprovacao,status,estado_publicacao) VALUES (?,'Guia B','INTERNO','PENDENTE','ATIVO','RASCUNHO')",[guideB.id_usuario]);
    const guideId=String(ga.insertId),otherGuideId=String(gb.insertId);
    await pool.execute("UPDATE tb_audit_control SET write_mode='DOMAIN_ONLY',legacy_readonly=1 WHERE id=1");
    await test('gestor consulta o proprio hotel inativo e nao hotel de terceiro',async()=>{
      assert.equal(String((await repository.managedHotel(managerA.id_usuario,a)).id_hotel),a);
      assert.equal(await repository.managedHotel(managerA.id_usuario,b),null);
      await assert.rejects(()=>catalog.get('hoteis',a,managerA),e=>e.status===404);
      await assert.rejects(()=>catalog.get('hoteis',b,managerA),e=>e.status===404);
      await assert.rejects(()=>catalog.patch('hoteis',managerA,b,{nome:'Negado',versao_esperada:1}),e=>e.status===404);
    });
    await test('guia nao edita ficha de terceiro',async()=>{
      await assert.rejects(()=>catalog.patch('guias',guideB,guideId,{descricao:'Negado',versao_esperada:1}),e=>e.status===404);
    });
    await test('catalogo publica vigente e exclui rascunho antes de paginar',async()=>{
      const list=await catalog.list('hoteis',null,{limit:100,offset:0});
      assert(list.some(row=>String(row.id_hotel)===legacyId));assert(!list.some(row=>String(row.id_hotel)===a));
    });
    await test('sucesso e auditoria confirmam juntos e versao incrementa',async()=>{
      await catalog.patch('guias',guideA,guideId,{valor_diaria:110,versao_esperada:1});
      const row=await repository.find('guias',guideId);assert.equal(Number(row.versao),2);assert.equal(Number(row.valor_diaria),110);
      const [logs]=await pool.execute("SELECT event_id,request_id,operation_id FROM tb_log_guia WHERE entidade_id_original=? AND resultado='SUCESSO'",[guideId]);
      assert.equal(logs.length,1);assert(logs[0].event_id);assert(logs[0].request_id);assert(logs[0].operation_id);
    });
    await test('formulario antigo recebe409 e falha permanece fora do rollback',async()=>{
      await assert.rejects(()=>catalog.patch('guias',guideA,guideId,{valor_diaria:120,versao_esperada:1}),e=>e.status===409);
      const [logs]=await pool.execute("SELECT COUNT(*) AS count FROM tb_log_guia WHERE entidade_id_original=? AND resultado='FALHA'",[guideId]);
      assert(Number(logs[0].count)>=1);assert.equal(Number((await repository.find('guias',guideId)).valor_diaria),110);
    });
    await test('falha de auditoria reverte negocio e registra falha duravel',async()=>{
      const original=audit.record;
      audit.record=async(input,tx)=>{if(!['FALHA','NEGADO'].includes(input.result))throw Error('P1_AUDIT_FAILURE_FIXTURE');return original(input,tx);};
      try{await assert.rejects(()=>catalog.patch('guias',guideA,guideId,{valor_diaria:130,versao_esperada:2}));}finally{audit.record=original;}
      const row=await repository.find('guias',guideId);assert.equal(Number(row.valor_diaria),110);assert.equal(Number(row.versao),2);
      const [logs]=await pool.execute("SELECT COUNT(*) AS count FROM tb_log_guia WHERE entidade_id_original=? AND resultado='FALHA'",[guideId]);assert(Number(logs[0].count)>=2);
    });
    await test('duas alteracoes concorrentes com mesma versao tem apenas um vencedor',async()=>{
      const runs=await Promise.allSettled([catalog.patch('guias',guideA,guideId,{valor_diaria:140,versao_esperada:2}),catalog.patch('guias',guideA,guideId,{valor_diaria:150,versao_esperada:2})]);
      assert.equal(runs.filter(r=>r.status==='fulfilled').length,1);assert.equal(runs.find(r=>r.status==='rejected').reason.status,409);
      assert.equal(Number((await repository.find('guias',guideId)).versao),3);
    });
    await test('edicao editorial retira guia publicado ate nova aprovacao',async()=>{
      await catalog.patch('guias',guideA,guideId,{descricao:'Descricao revisada',versao_esperada:3});
      const row=await repository.find('guias',guideId);assert.equal(row.estado_publicacao,'RASCUNHO');assert.equal(row.status_aprovacao,'PENDENTE');
      assert(!(await catalog.list('guias')).some(g=>String(g.id_guia)===guideId));
    });
    await test('revogacao de vinculo impede a proxima edicao',async()=>{
      await pool.execute('UPDATE tb_admin_hotel SET ativo=0 WHERE id_usuario=? AND id_hotel=?',[managerA.id_usuario,a]);
      await assert.rejects(()=>catalog.patch('hoteis',managerA,a,{descricao:'Negado',versao_esperada:1}),e=>e.status===404);
    });
    await test('payload privado nao entra nos diffs ou motivos',async()=>{
      const [logs]=await pool.query('SELECT motivo,diff FROM tb_log_guia');
      const serialized=JSON.stringify(logs);assert(!serialized.includes('Descricao revisada'));assert(!serialized.includes('@example.test'));assert(!serialized.includes('NAO_E_HASH_DE_LOGIN'));
    });
    const express=require('express');const app=express();app.use(require(path.join(root,'src/middlewares/audit')));app.use(express.json());
    app.use('/api/v1/guias',require(path.join(root,'src/routes/catalog.routes'))('guias'));
    app.use(require(path.join(root,'src/middlewares/error-handler')));
    const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    try{
      const address='http://127.0.0.1:'+server.address().port;
      await test('rota me vem antes de id e exige perfil GUIA, com DTO sem identidade',async()=>{
        for(const [actor,expected] of [[null,401],[client,403],[managerB,403],[admin,403],[guideB,200]]){
          const response=await fetch(address+'/api/v1/guias/me',{headers:actor?{Authorization:'Bearer '+signToken(actor)}:{}});
          assert.equal(response.status,expected);const body=await response.json();
          if(expected===200){assert.equal(body.data.id_guia,otherGuideId);assert(!JSON.stringify(body).includes('documento_identidade'));assert(!Object.hasOwn(body.data,'id_usuario'));}
        }
      });
    }finally{await new Promise(resolve=>server.close(resolve));}
    await test('legado original e mantido sem novas copias de sucesso',async()=>{
      const [rows]=await pool.query("SELECT * FROM tb_log WHERE acao='FIXTURE_P1_LEGADO'");assert.equal(JSON.stringify(rows),legacyOriginal);
      const [[{count}]]=await pool.query('SELECT COUNT(*) AS count FROM tb_log');assert.equal(Number(count),1);
    });
  }finally{connection.release();}
  console.log('P1_RESULT='+JSON.stringify({success:true,mysqlVersion:(await pool.query('SELECT VERSION() AS version'))[0][0].version,checks:results.length,results}));
})().catch(error=>{console.error('P1_FAIL '+(error.code||error.status||error.message));process.exitCode=1;}).finally(()=>pool.end());
