'use strict';
const crypto=require('node:crypto');
const {ApiError}=require('../utils/errors');
const key=()=>require('../config/env').JWT_SECRET;
const sign=payload=>crypto.createHmac('sha256',key()).update('audit-cursor-v1\0'+payload).digest();
const invalid=()=>{throw new ApiError(422,'CURSOR_INVALIDO','Cursor inválido; refaça a consulta');};
function encode(value) {
  const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+sign(body).toString('base64url');
}
function decode(value) {
  if(typeof value!=='string'||value.length>2048||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value))invalid();
  const [body,signature]=value.split('.');const actual=Buffer.from(signature,'base64url'),expected=sign(body);
  if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))invalid();
  let parsed;try{parsed=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));}catch{invalid();}
  const result=require('../validators/audit.schemas').cursor.safeParse(parsed);if(!result.success)invalid();return result.data;
}
function fingerprint(user,filters) {
  return crypto.createHash('sha256').update(JSON.stringify({userId:String(user.id_usuario),role:user.tipo_usuario,
    filters:Object.fromEntries(Object.entries(filters).filter(([,value])=>value!==undefined).sort(([a],[b])=>a.localeCompare(b)))})).digest('hex');
}
module.exports={encode,decode,fingerprint};
