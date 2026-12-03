'use strict';
const {randomBytes,randomUUID,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const env=require('../config/env');
const repository=require('../repositories/password-recovery.repository');
const transaction=require('../audit/transaction');
const context=require('../audit/context');
const audit=require('./domain-audit.service');
const security=require('../utils/security');
const schemas=require('../validators/password-recovery.schemas');
const {fail,ApiError}=require('../utils/errors');
const generic='Se houver uma conta elegivel, enviaremos as instrucoes de recuperacao.';
const complete='Senha alterada. Entre novamente com sua nova senha.';
const equal=(left,right)=>Buffer.isBuffer(left)&&Buffer.isBuffer(right)&&left.length===right.length&&timingSafeEqual(left,right);
const hash=token=>createHash('sha256').update(token).digest();
function fingerprint(input) { return createHmac('sha256',env.JWT_SECRET).update('hospedja-password-reset-v1\0').update(JSON.stringify([input.token,input.nova])).digest(); }
function accountKey(email) { return createHmac('sha256',env.JWT_SECRET).update('hospedja-password-request-v1\0').update(email).digest('hex'); }
function link(token) {
  const url=new URL(env.APP_PUBLIC_URL||'https://44.201.28.10');
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new Error('APP_PUBLIC_URL invalida');
  return url.origin+'/#/reset-password?token='+encodeURIComponent(token);
}
async function sendMail({to,kind,token}) {
  const {SESClient,SendEmailCommand}=require('@aws-sdk/client-ses');
  const client=new SESClient({region:env.AWS_REGION||'us-east-1'});
  try {
    const text=kind==='reset'?`Foi solicitada a recuperacao da sua senha no HospedJa.\n\nAbra o link abaixo para escolher uma nova senha. O link expira em 20 minutos e so pode ser usado uma vez.\n\n${link(token)}\n\nSe voce nao solicitou, ignore esta mensagem.`:
      'A senha da sua conta HospedJa foi alterada. Todas as sessoes anteriores foram revogadas. Se voce nao reconhece esta acao, procure a administracao do projeto.';
    await client.send(new SendEmailCommand({Source:env.SES_FROM_EMAIL,Destination:{ToAddresses:[to]},
      Message:{Subject:{Charset:'UTF-8',Data:kind==='reset'?'HospedJa — recuperar senha':'HospedJa — senha alterada'},Body:{Text:{Charset:'UTF-8',Data:text}}}}));
  } finally { client.destroy(); }
}
async function failure(error,userId=null,audits=audit) {
  try {
    await audits.independent({event:'RECUPERACAO_RECUSADA',entityId:userId,subjectId:userId,
      result:error.status===429?'NEGADO':error.status>=500?'FALHA':'NEGADO',reason:error.code||'REQUISICAO_RECUSADA'});
    context.failed.add(error);
  } catch { const unavailable=new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponivel; tente novamente mais tarde');context.failed.add(unavailable);throw unavailable; }
}
function createService(overrides={}) {
  const repo=overrides.repository||repository,txs=overrides.transaction||transaction,audits=overrides.audit||audit;
  const mail=overrides.sendMail||sendMail,schedule=overrides.schedule||((callback)=>setImmediate(callback));
  const now=overrides.now||(()=>Date.now()),hashPassword=overrides.hashPassword||security.hashPassword;
  const requestWindow=new Map();
  function accountAllowed(email) {
    const key=accountKey(email),stamp=now();
    let item=requestWindow.get(key);
    if(!item||item.until<=stamp){item={count:0,until:stamp+3600000};requestWindow.set(key,item);}
    item.count++;
    if(requestWindow.size>5000)for(const [entry,value]of requestWindow)if(value.until<=stamp)requestWindow.delete(entry);
    // Limite de memória mesmo sob endereços aleatórios; resposta continua genérica.
    if(requestWindow.size>10000)requestWindow.delete(requestWindow.keys().next().value);
    return item.count<=3;
  }
  function dispatch(message) {
    schedule(async()=>{
      try { await mail(message); }
      catch {
        try {
          const record=await audits.independent({event:'RECUPERACAO_RECUSADA',result:'FALHA',reason:'ENVIO_EMAIL_FALHOU'});
          require('../utils/logger').warn('password_email_failed',{request_id:context.get().requestId,event_id:record.eventId});
        } catch { require('../utils/logger').error('password_email_audit_failed',{request_id:context.get().requestId}); }
      }
    });
  }
  async function requestRecovery(input) {
    const parsed=schemas.request.safeParse(input);
    if(!parsed.success)fail(422,'DADOS_INVALIDOS','Informe um email valido');
    const email=parsed.data.email;
    if(!accountAllowed(email)) {
      await audits.independent({event:'RECUPERACAO_RECUSADA',result:'NEGADO',reason:'MUITAS_TENTATIVAS'});
      return {message:generic};
    }
    // Gerar também para endereço ausente; token em claro existe só nesta memória.
    const token=randomBytes(32).toString('base64url'),tokenHash=hash(token);
    let recipient=null;
    try {
      await txs.run(async tx=>{
        const user=await repo.userByEmail(email,tx);
        if(user?.status==='ATIVO') {
          const id=randomUUID();
          await repo.revoke(user.id_usuario,id,tx);
          await repo.create({id,userId:user.id_usuario,hash:tokenHash,expiresAt:new Date(now()+1200000),requestId:context.get().requestId||randomUUID()},tx);
          recipient=user.email;
        }
        await audits.record({event:'RECUPERACAO_SOLICITADA',entityId:user?.status==='ATIVO'?user.id_usuario:null,
          subjectId:user?.status==='ATIVO'?user.id_usuario:null,safeChanges:{}},tx);
      });
    } catch(error) { await failure(error,null,audits);throw new ApiError(503,'RECUPERACAO_INDISPONIVEL','Nao foi possivel processar a solicitacao. Tente novamente.'); }
    // Envio após commit, fora do tempo da resposta: existência da conta não aguarda rede SES.
    if(recipient)dispatch({to:recipient,kind:'reset',token});
    return {message:generic};
  }
  async function resetPassword(input,key) {
    const parsed=schemas.reset.safeParse(input),parsedKey=schemas.key.safeParse(key);
    if(!parsed.success||!parsedKey.success)fail(422,'DADOS_INVALIDOS','Confira o link, as senhas e a identificacao da operacao');
    const data=parsed.data,tokenHash=hash(data.token),requestFingerprint=fingerprint(data);
    let userId=null,notification=null;
    try {
      const reference=await repo.find(tokenHash);
      if(!reference?.id_usuario)fail(400,'RECUPERACAO_INVALIDA','Link invalido, expirado ou ja utilizado');
      userId=reference.id_usuario;
      // bcrypt fora do bloqueio de linha; o token será validado novamente sob lock.
      const newHash=await hashPassword(data.nova);
      const result=await txs.run(async tx=>{
        const user=await repo.lockUser(userId,tx),record=await repo.lockToken(tokenHash,tx);
        if(!user||user.status!=='ATIVO'||!record||String(record.id_usuario)!==String(userId))fail(400,'RECUPERACAO_INVALIDA','Link invalido, expirado ou ja utilizado');
        if(record.usado_em) {
          if(record.idempotency_key===parsedKey.data&&equal(record.payload_fingerprint,requestFingerprint))return {message:complete};
          fail(400,'RECUPERACAO_INVALIDA','Link invalido, expirado ou ja utilizado');
        }
        const expiration=record.expira_em instanceof Date?record.expira_em:new Date(String(record.expira_em).replace(' ','T')+'Z');
        if(record.revogado_em||expiration.getTime()<=now())fail(400,'RECUPERACAO_INVALIDA','Link invalido, expirado ou ja utilizado');
        const other=await repo.keyOwner(parsedKey.data,tx);
        if(other&&other.id_recuperacao!==record.id_recuperacao)fail(409,'OPERACAO_REUTILIZADA','Identificacao da operacao ja utilizada');
        await repo.changePassword(userId,newHash,tx);
        await repo.consume(record.id_recuperacao,parsedKey.data,requestFingerprint,tx);
        await repo.revoke(userId,record.id_recuperacao,tx);
        await audits.record({event:'SENHA_RECUPERADA',entityId:userId,subjectId:userId,safeChanges:{}},tx);
        notification={to:user.email,kind:'changed'};
        return {message:complete};
      });
      if(notification)dispatch(notification);
      return result;
    } catch(error) {
      await failure(error,userId,audits);
      if(error instanceof ApiError)throw error;
      throw new ApiError(503,'RECUPERACAO_INDISPONIVEL','Nao foi possivel processar a solicitacao. Tente novamente.');
    }
  }
  const scoped=fn=>(...args)=>context.get().operationId?fn(...args):context.run({},()=>fn(...args));
  return {requestRecovery:scoped(requestRecovery),resetPassword:scoped(resetPassword)};
}
module.exports={...createService(),createService,accountKey,link,hash,fingerprint};
