'use strict';
// Somente o projeto Docker de testes MySQL 8.4; nunca executa em host remoto.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
if(process.env.NODE_ENV!=='test'||process.env.DB_HOST!=='db'||process.env.DB_USER!=='hospedja_prof_tests')
  throw Error('Execute exclusivamente no compose.professional-tests.yaml');
const pool=require('../../../src/config/database');
const app=require('../../../src/app');
const context=require('../../../src/audit/context');
const audit=require('../../../src/services/domain-audit.service');
const security=require('../../../src/utils/security');
const media=require('../../../src/services/media.service');
const recovery=require('../../../src/services/password-recovery.service');
const mediaRepo=require('../../../src/repositories/media.repository');
const sharp=require('sharp');
let current='preparacao',server;
const results=[];
async function test(name,fn){current=name;await fn();results.push({name,status:'PASS'});console.log('PASS '+name);}
async function expectStatus(promise,status){let rejected;try{await promise;}catch(error){rejected=error;}assert.ok(rejected,'operacao deveria ser recusada');if(status!==undefined)assert.equal(rejected.status,status,'codigo da recusa inesperado');}
function cpf(){const digits=Array.from({length:9},()=>Math.floor(Math.random()*10));for(let length=9;length<=10;length++){const sum=digits.reduce((total,digit,index)=>total+digit*(length+1-index),0);const check=(sum*10)%11;digits.push(check===10?0:check);}return digits.join('');}
const nonce=Date.now()+'-'+randomUUID().slice(0,8);
async function user(role){const password='TesteIntegracao#2026';const hash=await security.hashPassword(password);
  const [row]=await pool.execute('INSERT INTO tb_usuario(nome,email,cpf,senha_hash,tipo_usuario,status) VALUES (?,?,?,?,?,?)',
    ['Teste isolado '+role,`${role.toLowerCase()}-${nonce}-${randomUUID().slice(0,4)}@example.test`,cpf(),hash,role,'ATIVO']);
  return {id_usuario:String(row.insertId),tipo_usuario:role,status:'ATIVO',token_version:0,password};}
async function hotel(name){const [row]=await pool.execute(`INSERT INTO tb_hotel(nome,status,estado_publicacao,publicado_legado) VALUES (?,'ATIVO','APROVADA',0)`,[name]);return String(row.insertId);}
const as=(actor,fn)=>context.run({actor},fn);
async function getVersion(table,pk,id){const [[row]]=await pool.execute(`SELECT versao FROM ${table} WHERE ${pk}=?`,[id]);return Number(row.versao);}
async function main(){
  const guideA=await user('GUIA'),guideB=await user('GUIA'),managerA=await user('GESTOR_HOSPEDAGEM'),managerB=await user('GESTOR_HOSPEDAGEM'),admin=await user('ADMIN'),client=await user('CLIENTE'),otherClient=await user('CLIENTE');
  const hotelA=await hotel('Teste foto A '+nonce),hotelB=await hotel('Teste foto B '+nonce);
  await pool.execute('INSERT INTO tb_admin_hotel(id_usuario,id_hotel,ativo) VALUES (?,?,1),(?,?,1)',[managerA.id_usuario,hotelA,managerB.id_usuario,hotelB]);
  const [guideInsert]=await pool.execute(`INSERT INTO tb_guia(id_usuario,nome,tipo_guia,status,status_aprovacao,estado_publicacao,publicado_legado)
    VALUES (?,?,'INTERNO','ATIVO','APROVADO','APROVADA',0)`,[guideA.id_usuario,'Guia teste isolado '+nonce]);
  const guideId=String(guideInsert.insertId);
  const [otherGuideInsert]=await pool.execute(`INSERT INTO tb_guia(id_usuario,nome,tipo_guia,status,status_aprovacao,estado_publicacao,publicado_legado)
    VALUES (?,?,'INTERNO','ATIVO','APROVADO','APROVADA',0)`,[guideB.id_usuario,'Outro guia isolado '+nonce]);
  assert.ok(otherGuideInsert.insertId);
  const [roomInsert]=await pool.execute(`INSERT INTO tb_tipo_quarto(id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel,status,estado_publicacao,publicado_legado)
    VALUES (?,'Quarto isolado','STANDARD',2,100,1,'DISPONIVEL','APROVADA',0)`,[hotelA]);
  const roomId=String(roomInsert.insertId);
  const file={buffer:await sharp({create:{width:640,height:480,channels:3,background:'#5c327e'}}).jpeg().withMetadata().toBuffer()};
  let guidePhoto;
  await test('upload JPEG reprocessado, EXIF removido e auditoria transacional',async()=>{
    const result=await as(guideA,()=>media.upload('ownGuide',{},guideA,{versao_esperada:1,legenda:'Imagem de teste'},file));
    guidePhoto=result.foto;assert.equal(result.versao_recurso,2);
    const [[parent]]=await pool.execute('SELECT estado_publicacao,status_aprovacao FROM tb_guia WHERE id_guia=?',[guideId]);
    assert.equal(parent.estado_publicacao,'RASCUNHO');assert.equal(parent.status_aprovacao,'PENDENTE');
    const [[record]]=await pool.execute('SELECT storage_key FROM tb_foto_guia WHERE id_foto=?',[guidePhoto.id]);
    const metadata=await sharp(await fs.readFile(media.filePath(record.storage_key))).metadata();assert.equal(metadata.format,'webp');assert.equal(metadata.exif,undefined);
    const [[count]]=await pool.execute("SELECT COUNT(*) AS total FROM tb_log_guia WHERE entidade_id_original=? AND evento='GUIA_FOTO_ADICIONADA' AND resultado='SUCESSO'",[guideId]);assert.equal(Number(count.total),1);
  });
  await test('foto pendente invisivel ao visitante e outro guia',async()=>{
    await expectStatus(media.read('GUIA',guidePhoto.id),404);await expectStatus(media.read('GUIA',guidePhoto.id,guideB),404);
    assert.equal((await media.read('GUIA',guidePhoto.id,guideA)).isPublic,false);
  });
  await test('foto aprovada pode ser lida sem token',async()=>{
    await pool.execute("UPDATE tb_guia SET estado_publicacao='APROVADA',status_aprovacao='APROVADO' WHERE id_guia=?",[guideId]);
    assert.equal((await media.read('GUIA',guidePhoto.id)).isPublic,true);
  });
  await test('versao antiga e edicao de foto alheia recusadas',async()=>{
    await expectStatus(as(guideA,()=>media.patch('ownGuide',{photoId:guidePhoto.id},guideA,{versao_esperada:1,legenda:'nao gravar'})),409);
    await expectStatus(as(guideB,()=>media.patch('ownGuide',{photoId:guidePhoto.id},guideB,{versao_esperada:1,legenda:'nao gravar'})),404);
  });
  await test('falha de auditoria reverte foto e versao mas falha permanece',async()=>{
    const before=await getVersion('tb_guia','id_guia',guideId),original=audit.record;
    audit.record=async(event,tx)=>{if(event.event==='GUIA_FOTO_ALTERADA')throw Error('falha controlada');return original(event,tx);};
    try { await expectStatus(as(guideA,()=>media.patch('ownGuide',{photoId:guidePhoto.id},guideA,{versao_esperada:before,legenda:'nao gravar rollback'})),undefined); }
    finally {audit.record=original;}
    assert.equal(await getVersion('tb_guia','id_guia',guideId),before);
    const [[photo]]=await pool.execute('SELECT legenda FROM tb_foto_guia WHERE id_foto=?',[guidePhoto.id]);assert.equal(photo.legenda,'Imagem de teste');
    const [[count]]=await pool.execute("SELECT COUNT(*) AS total FROM tb_log_guia WHERE entidade_id_original=? AND evento='GUIA_FOTO_ALTERADA' AND resultado='FALHA'",[guideId]);assert.ok(Number(count.total)>=1);
  });
  await test('concorrencia de upload so aceita uma versao',async()=>{
    const v=await getVersion('tb_guia','id_guia',guideId);
    const settled=await Promise.allSettled([as(guideA,()=>media.upload('ownGuide',{},guideA,{versao_esperada:v},file)),as(guideA,()=>media.upload('ownGuide',{},guideA,{versao_esperada:v},file))]);
    assert.equal(settled.filter(result=>result.status==='fulfilled').length,1);assert.equal(settled.find(result=>result.status==='rejected').reason.status,409);
  });
  await test('gestor nao envia foto ao hotel de terceiro',async()=>{
    await expectStatus(media.target('managedHotel',{hotelId:hotelA},managerB),404);
  });
  await test('foto de quarto retira publicacao do quarto e hotel',async()=>{
    const result=await as(managerA,()=>media.upload('managedRoom',{hotelId:hotelA,roomId},managerA,{versao_esperada:1},file));assert.ok(result.foto.id);
    const [[parent]]=await pool.execute('SELECT estado_publicacao FROM tb_hotel WHERE id_hotel=?',[hotelA]);assert.equal(parent.estado_publicacao,'RASCUNHO');
    await expectStatus(media.read('QUARTO',result.foto.id),404);
  });
  await test('solicitacao antiga nao contorna revogacao de vinculo',async()=>{
    const [appInsert]=await pool.execute('INSERT INTO tb_solicitacao_hospedagem(id_usuario,id_hotel,vinculo_concedido) VALUES (?,?,1)',[managerA.id_usuario,hotelA]);
    await pool.execute('UPDATE tb_admin_hotel SET ativo=0 WHERE id_usuario=? AND id_hotel=?',[managerA.id_usuario,hotelA]);
    await expectStatus(media.target('applicationHotel',{applicationId:String(appInsert.insertId)},managerA),404);
  });
  await test('imagem malformada e traversal recusados',async()=>{
    await expectStatus(media.processImage({buffer:Buffer.from('<svg></svg>')}),415);
    assert.throws(()=>media.filePath('../api.env'),error=>error.status===404);
  });
  await test('matriz HTTP fotos: todos os prefixos, metodos, perfis e terceiros',async()=>{
    server=http.createServer(app);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    const draftHotel=await hotel('Solicitacao isolada '+nonce);
    await pool.execute("UPDATE tb_hotel SET estado_publicacao='RASCUNHO',publicado_legado=0 WHERE id_hotel=?",[draftHotel]);
    const [application]=await pool.execute('INSERT INTO tb_solicitacao_hospedagem(id_usuario,id_hotel,vinculo_concedido) VALUES (?,?,0)',[client.id_usuario,draftHotel]);
    const [draftRoom]=await pool.execute(`INSERT INTO tb_tipo_quarto(id_hotel,nome,tipo,capacidade,valor_diaria,quantidade_disponivel)
      VALUES (?,'Quarto rascunho','STANDARD',2,100,1)`,[draftHotel]);
    // Reativar somente este vínculo local para os casos de gestor autorizado.
    await pool.execute('UPDATE tb_admin_hotel SET ativo=1 WHERE id_usuario=? AND id_hotel=?',[managerA.id_usuario,hotelA]);
    const paths=[
      {url:'/api/v1/guias/me/fotos',owner:guideA,wrong:managerA},
      {url:'/api/v1/admin/guias/'+guideId+'/fotos',owner:admin,wrong:guideA},
      {url:'/api/v1/minhas-hospedagens/'+hotelA+'/fotos',owner:managerA,wrong:client,third:managerB},
      {url:'/api/v1/minhas-hospedagens/'+hotelA+'/quartos/'+roomId+'/fotos',owner:managerA,wrong:guideA,third:managerB},
      {url:'/api/v1/solicitacoes-hospedagem/'+application.insertId+'/fotos',owner:client,wrong:guideA,third:otherClient},
      {url:'/api/v1/solicitacoes-hospedagem/'+application.insertId+'/quartos/'+draftRoom.insertId+'/fotos',owner:client,wrong:guideA,third:otherClient}
    ];
    async function call(url,method,actor,body){const response=await fetch(base+url,{method,headers:{...(actor?{Authorization:'Bearer '+security.signToken(actor)}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return response;}
    for(const item of paths){
      const own=await call(item.url,'GET',item.owner);assert.equal(own.status,200,'listagem autorizada');const data=(await own.json()).data;
      const body={versao_esperada:data.versao_recurso};
      for(const method of ['GET','POST','PATCH','DELETE']){
        const url=item.url+(['PATCH','DELETE'].includes(method)?'/18446744073709551615':'');
        const content=method==='GET'?undefined:method==='PATCH'?{...body,legenda:'Teste isolado'}:body;
        assert.equal((await call(url,method,null,content)).status,401,'anonimo');
        assert.equal((await call(url,method,item.wrong,content)).status,403,'perfil errado');
        if(item.third)assert.equal((await call(url,method,item.third,content)).status,404,'recurso privado de terceiro');
      }
      assert.equal((await call(item.url,'POST',item.owner,body)).status,422,'arquivo obrigatorio');
      assert.equal((await call(item.url+'/18446744073709551615','PATCH',item.owner,{...body,legenda:'Teste isolado'})).status,404,'foto inexistente');
      assert.equal((await call(item.url+'/18446744073709551615','DELETE',item.owner,body)).status,404,'foto inexistente');
    }
    const privateImage='/api/v1/media/GUIA/'+guidePhoto.id;
    assert.equal((await call(privateImage,'GET',null)).status,404,'foto pendente publica');
    const privateResponse=await call(privateImage,'GET',guideA);assert.equal(privateResponse.status,200);assert.ok(privateResponse.headers.get('cache-control').includes('no-store'));
    assert.equal((await call(privateImage,'GET',guideB)).status,404,'foto privada de outro guia');
    await pool.execute("UPDATE tb_guia SET estado_publicacao='APROVADA',status_aprovacao='APROVADO' WHERE id_guia=?",[guideId]);
    const publicResponse=await call(privateImage,'GET',null);assert.equal(publicResponse.status,200);assert.equal(publicResponse.headers.get('content-type'),'image/webp');assert.ok(publicResponse.headers.get('cache-control').startsWith('public'));
    assert.equal((await call('/api/v1/guias/'+guideId+'/fotos','GET',null)).status,200,'galeria publica');
  });
  const mail=[],pending=[];
  const service=recovery.createService({sendMail:async message=>mail.push(message),schedule:fn=>pending.push(fn)});
  async function issue(){
    const [[profile]]=await pool.execute('SELECT email FROM tb_usuario WHERE id_usuario=?',[guideA.id_usuario]);
    const message=await service.requestRecovery({email:profile.email});
    while(pending.length)await pending.shift()();
    return {token:mail.filter(message=>message.kind==='reset').at(-1).token,message};
  }
  await test('recuperacao persiste apenas hash e resposta generica',async()=>{
    const issued=await issue();const missing=await service.requestRecovery({email:'ausente-'+nonce+'@example.test'});assert.deepEqual(issued.message,missing);
    const [[record]]=await pool.execute('SELECT token_hash FROM tb_recuperacao_senha WHERE id_usuario=? ORDER BY criado_em DESC LIMIT 1',[guideA.id_usuario]);
    assert.ok(Buffer.from(record.token_hash).equals(recovery.hash(issued.token)));assert.equal(Object.hasOwn(issued.message,'token'),false);
  });
  await test('token expirado nao muda senha',async()=>{
    // Simula um token emitido há 21 min (validade 20 min), preservando a CHECK expira_em>criado_em.
    const issued=await issue();await pool.execute('UPDATE tb_recuperacao_senha SET criado_em=UTC_TIMESTAMP(6)-INTERVAL 21 MINUTE,expira_em=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE WHERE token_hash=?',[recovery.hash(issued.token)]);
    await expectStatus(service.resetPassword({token:issued.token,nova:'NovaSenha#2026',confirmacao:'NovaSenha#2026'},randomUUID()),400);
  });
  let winningKey,winningBody;
  await test('reset concorrente tem um commit e revoga senha/JWT anteriores',async()=>{
    const issued=await issue(),keys=[randomUUID(),randomUUID()];winningBody={token:issued.token,nova:'NovaSenha#2026',confirmacao:'NovaSenha#2026'};
    const settled=await Promise.allSettled(keys.map(key=>service.resetPassword(winningBody,key)));
    assert.equal(settled.filter(result=>result.status==='fulfilled').length,1);winningKey=keys[settled.findIndex(result=>result.status==='fulfilled')];
    const [[user]]=await pool.execute('SELECT senha_hash,token_version FROM tb_usuario WHERE id_usuario=?',[guideA.id_usuario]);
    assert.equal(await security.verifyPassword('NovaSenha#2026',user.senha_hash),true);assert.equal(await security.verifyPassword(guideA.password,user.senha_hash),false);assert.equal(Number(user.token_version),1);
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/usuarios/me',{headers:{Authorization:'Bearer '+security.signToken(guideA)}});assert.equal(response.status,401);
  });
  await test('replay idempotente nao incrementa versao novamente; outra chave falha',async()=>{
    await service.resetPassword(winningBody,winningKey);
    await expectStatus(service.resetPassword(winningBody,randomUUID()),400);
    const [[user]]=await pool.execute('SELECT token_version FROM tb_usuario WHERE id_usuario=?',[guideA.id_usuario]);assert.equal(Number(user.token_version),1);
  });
  await test('auditoria falhando reverte senha e consumo de token',async()=>{
    // Serviço novo reinicia apenas limitador de teste; não cria bypass HTTP.
    const queued=[],messages=[];const sender={sendMail:async message=>messages.push(message),schedule:fn=>queued.push(fn)};
    const normal=recovery.createService(sender);
    const [[user]]=await pool.execute('SELECT email,senha_hash,token_version FROM tb_usuario WHERE id_usuario=?',[guideA.id_usuario]);
    await normal.requestRecovery({email:user.email});while(queued.length)await queued.shift()();
    const resetToken=messages.at(-1).token;
    const failing=recovery.createService({...sender,audit:{...audit,record:async(event,tx)=>{if(event.event==='SENHA_RECUPERADA')throw Error('falha controlada');return audit.record(event,tx);}}});
    await expectStatus(failing.resetPassword({token:resetToken,nova:'OutraSenha#2026',confirmacao:'OutraSenha#2026'},randomUUID()),503);
    const [[after]]=await pool.execute('SELECT senha_hash,token_version FROM tb_usuario WHERE id_usuario=?',[guideA.id_usuario]);
    assert.equal(after.senha_hash,user.senha_hash,'hash deve permanecer igual apos rollback');assert.equal(Number(after.token_version),Number(user.token_version));
    const [[record]]=await pool.execute('SELECT usado_em FROM tb_recuperacao_senha WHERE token_hash=?',[recovery.hash(resetToken)]);assert.equal(record.usado_em,null);
    const [[failures]]=await pool.execute("SELECT COUNT(*) AS total FROM tb_log_seguranca WHERE subject_id_original=? AND evento='RECUPERACAO_RECUSADA'",[guideA.id_usuario]);assert.ok(Number(failures.total)>=1);
  });
  await test('auditoria nao contem token, senha ou hash de recuperacao',async()=>{
    const [rows]=await pool.execute("SELECT diff,motivo,metadados FROM tb_log_seguranca WHERE evento IN ('RECUPERACAO_SOLICITADA','RECUPERACAO_RECUSADA') AND subject_id_original=?",[guideA.id_usuario]);
    const safe=JSON.stringify(rows);assert.equal(safe.includes(winningBody.token),false);assert.equal(safe.includes(winningBody.nova),false);assert.equal(safe.includes('token_hash'),false);
  });
  console.log(JSON.stringify({suite:'media-password-mysql84',success:true,passed:results.length,productionContacted:false,mailTransport:'mock-in-memory',checks:results}));
}
main().catch(error=>{console.error('FAIL '+current+' ('+(error.code||error.name)+')');process.exitCode=1;})
  .finally(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await pool.end();});
