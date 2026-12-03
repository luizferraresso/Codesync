'use strict';
const crypto=require('node:crypto');
const env=require('../config/env');
const pool=require('../config/database');
const users=require('../repositories/user.repository');
const transaction=require('../audit/transaction');
const context=require('../audit/context');
const audit=require('./domain-audit.service');
const {signToken}=require('../utils/security');
const {ApiError}=require('../utils/errors');
const mail=require('./mfa-mail.service');
const TTL=300000, MAX=5, SEND_INTERVAL=60000;
function key(){
  if(!/^[a-fA-F0-9]{64}$/.test(env.MFA_ENCRYPTION_KEY||''))throw new ApiError(503,'MFA_INDISPONIVEL','Verificação de segurança indisponível');
  return Buffer.from(env.MFA_ENCRYPTION_KEY,'hex');
}
const hash=value=>crypto.createHash('sha256').update(value).digest();
const mac=(challenge,code)=>crypto.createHmac('sha256',key()).update('hospedja-email-mfa-v1\0').update(challenge).update('\0').update(code).digest();
const equal=(a,b)=>Buffer.isBuffer(a)&&Buffer.isBuffer(b)&&a.length===b.length&&crypto.timingSafeEqual(a,b);
function invalid(){return new ApiError(401,'MFA_INVALIDO','Código incorreto, já utilizado ou expirado.');}
function limited(){return new ApiError(429,'MUITAS_TENTATIVAS','Muitas tentativas. Aguarde e tente novamente.');}
async function auditFailure(error,userId=null){
  if(context.failed.has(error))return;
  try{
    await audit.independent({event:'AUTENTICACAO',entityId:userId,subjectId:userId,result:error.status>=500?'FALHA':'NEGADO',reason:error.auditCode||error.code});
    context.failed.add(error);
  }catch{
    const unavailable=new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponível; tente novamente mais tarde');context.failed.add(unavailable);throw unavailable;
  }
}
async function lock(tx,id){
  const [[user]]=await tx.execute('SELECT id_usuario,email,status,token_version FROM tb_usuario WHERE id_usuario=? FOR UPDATE',[id]);
  const [[row]]=await tx.execute('SELECT * FROM tb_usuario_mfa_email WHERE id_usuario=? FOR UPDATE',[id]);
  return {user,row};
}
const blocked=(row,now)=>Number(row.attempt_until)>now&&Number(row.attempts)>=MAX;
async function begin(candidate){
  key();
  const challenge=crypto.randomBytes(32).toString('base64url');
  const challengeHash=hash(challenge),code=String(crypto.randomInt(0,1000000)).padStart(6,'0');
  const recipient=await transaction.run(async tx=>{
    const {user,row}=await lock(tx,candidate.id_usuario),now=Date.now();
    if(!user||user.status!=='ATIVO'||Number(user.token_version)!==Number(candidate.token_version)||user.email!==candidate.email)throw invalid();
    if(row&&(blocked(row,now)||now-Number(row.last_sent)<SEND_INTERVAL))throw limited();
    if(!row)await tx.execute('INSERT INTO tb_usuario_mfa_email (id_usuario) VALUES (?)',[user.id_usuario]);
    await tx.execute('UPDATE tb_usuario_mfa_email SET challenge_hash=?,code_mac=?,challenge_expires=?,challenge_version=?,last_sent=? WHERE id_usuario=?',[challengeHash,mac(challenge,code),now+TTL,user.token_version,now,user.id_usuario]);
    return user.email;
  });
  try { await mail.sendCode(recipient,code); }
  catch {
    // Nunca devolver o código nem liberar a sessão quando o envio falhar.
    await pool.execute('UPDATE tb_usuario_mfa_email SET challenge_hash=NULL,code_mac=NULL,challenge_expires=NULL,challenge_version=NULL WHERE id_usuario=? AND challenge_hash=?',[candidate.id_usuario,challengeHash]);
    throw new ApiError(503,'MFA_ENVIO_FALHOU','Não foi possível enviar o código. Aguarde um minuto e tente novamente.','ENVIO_EMAIL_FALHOU');
  }
  return {mfaRequired:true,challenge,expiresIn:300};
}
async function verify({challenge,code}){
  let userId=null;
  try{
    const challengeHash=hash(challenge);
    const [[reference]]=await pool.execute('SELECT id_usuario FROM tb_usuario_mfa_email WHERE challenge_hash=?',[challengeHash]);
    if(!reference)throw invalid();
    userId=reference.id_usuario;
    const result=await transaction.run(async tx=>{
      const {user,row}=await lock(tx,userId),now=Date.now();
      if(!user||user.status!=='ATIVO'||!row||!equal(row.challenge_hash,challengeHash)||Number(row.challenge_expires)<=now||Number(row.challenge_version)!==Number(user.token_version))throw invalid();
      if(blocked(row,now))throw limited();
      if(!/^\d{6}$/.test(code)||!equal(row.code_mac,mac(challenge,code))){
        const attempts=Number(row.attempt_until)>now?Number(row.attempts)+1:1;
        const until=attempts>=MAX?now+TTL:Number(row.attempt_until)>now?Number(row.attempt_until):now+TTL;
        await tx.execute('UPDATE tb_usuario_mfa_email SET attempts=?,attempt_until=? WHERE id_usuario=?',[attempts,until,userId]);
        const error=attempts>=MAX?limited():invalid();
        await audit.record({event:'AUTENTICACAO',entityId:userId,subjectId:userId,result:'NEGADO',reason:error.code},tx);
        return {error};
      }
      await tx.execute('UPDATE tb_usuario_mfa_email SET attempts=0,attempt_until=0,challenge_hash=NULL,code_mac=NULL,challenge_expires=NULL,challenge_version=NULL WHERE id_usuario=?',[userId]);
      const profile=await users.byId(userId);
      context.setActor(profile);
      await audit.record({event:'AUTENTICACAO',entityId:userId,subjectId:userId,result:'SUCESSO',reason:'OPERACAO_CONCLUIDA'},tx);
      return {token:signToken(user,true),token_type:'Bearer',expires_in:env.JWT_EXPIRES_IN,user:profile};
    });
    if(result.error){context.failed.add(result.error);throw result.error;}
    return result;
  }catch(error){await auditFailure(error,userId);throw error;}
}
module.exports={begin,verify,auditFailure};
