'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const env=require('../config/env');
const repository=require('../repositories/media.repository');
const transaction=require('../audit/transaction');
const context=require('../audit/context');
const audit=require('./domain-audit.service');
const {fail,ApiError}=require('../utils/errors');
const schemas=require('../validators/media.schemas');
const maxBytes=5*1024*1024,maxPixels=16000000;
let processing=Promise.resolve();

function unreadable() { fail(415,'FORMATO_FOTO_INVALIDO','Nao foi possivel ler esta imagem; envie outra foto JPEG, PNG ou WebP'); }
function tooManyPixels() { fail(413,'FOTO_MUITO_GRANDE','A foto passa de 16 megapixels; reduza a resolucao e envie novamente'); }
function invalid() { fail(422,'DADOS_INVALIDOS','Dados de foto invalidos'); }
function parse(schema,body) { const result=schema.safeParse(body);if(!result.success)invalid();return result.data; }
function version(expected,parent) { if(Number(parent.versao)!==expected)fail(409,'VERSAO_DESATUALIZADA','O cadastro mudou. Atualize a tela e tente novamente.'); }
function published(parent,domain) {
  const editorial=parent.estado_publicacao==='APROVADA'||(parent.estado_publicacao==null&&Number(parent.publicado_legado)===1);
  return editorial&&(domain==='QUARTO'?parent.status==='DISPONIVEL':parent.status==='ATIVO')&&
    (domain!=='GUIA'||parent.status_aprovacao==='APROVADO');
}
function rootPath() { return path.resolve(env.MEDIA_ROOT||process.env.MEDIA_ROOT||'/var/lib/hospedja/media'); }
function filePath(key,thumbnail=false) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/.test(key||''))fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
  return path.join(rootPath(),thumbnail?key.replace('.webp','-thumb.webp'):key);
}
function photoDto(row,domain,parent) {
  return {id:String(row.id),dominio:domain,entidade_id:String(row.parent_id),legenda:row.legenda??null,
    principal:Boolean(row.principal),ordem:Number(row.ordem),largura:row.largura==null?null:Number(row.largura),
    altura:row.altura==null?null:Number(row.altura),bytes:row.bytes==null?null:Number(row.bytes),formato:row.mime_type??null,
    url_leitura:row.storage_key?`/api/v1/media/${domain}/${row.id}`:null,
    thumbnail_url:row.storage_key?`/api/v1/media/${domain}/${row.id}/thumbnail`:null,
    versao:Number(parent.versao),versao_recurso:Number(parent.versao)};
}
async function target(kind,params,user,tx,lock=false) {
  const current=user&&await repository.activeUser(user.id_usuario,tx,lock);
  if(!current||current.status!=='ATIVO')fail(401,'USUARIO_INATIVO','Conta indisponivel');
  const admin=current.tipo_usuario==='ADMIN';
  let domain,parentId,hotelId,application;
  if(kind==='ownGuide') {
    if(current.tipo_usuario!=='GUIA')fail(403,'ACESSO_NEGADO','Perfil sem acesso a esta area');
    domain='GUIA';parentId=await repository.ownGuide(current.id_usuario,tx);
  } else if(kind==='adminGuide') {
    if(!admin)fail(403,'ACESSO_NEGADO','Perfil sem acesso a esta area');
    domain='GUIA';parentId=params.guideId;
  } else if(kind==='managedHotel'||kind==='managedRoom') {
    if(!admin&&current.tipo_usuario!=='GESTOR_HOSPEDAGEM')fail(403,'ACESSO_NEGADO','Perfil sem acesso a esta area');
    hotelId=params.hotelId;
    if(!admin&&!await repository.manager(current.id_usuario,hotelId,tx,lock))fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
    domain=kind==='managedRoom'?'QUARTO':'HOTEL';parentId=domain==='QUARTO'?params.roomId:hotelId;
  } else if(kind==='applicationHotel'||kind==='applicationRoom') {
    if(!['CLIENTE','GESTOR_HOSPEDAGEM','ADMIN'].includes(current.tipo_usuario))fail(403,'ACESSO_NEGADO','Perfil sem acesso a esta area');
    application=await repository.application(params.applicationId,tx,lock);
    if(!application||(!admin&&String(application.id_usuario)!==String(current.id_usuario)))fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
    if(!admin&&Number(application.vinculo_concedido)===1&&
      (current.tipo_usuario!=='GESTOR_HOSPEDAGEM'||!await repository.manager(current.id_usuario,application.id_hotel,tx,lock)))
      fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
    hotelId=application.id_hotel;domain=kind==='applicationRoom'?'QUARTO':'HOTEL';parentId=domain==='QUARTO'?params.roomId:hotelId;
  } else throw new Error('Contexto interno de foto invalido');
  if(!parentId)fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
  const hotel=hotelId?await repository.parent('HOTEL',hotelId,tx,lock):null;
  const parent=domain==='HOTEL'&&hotel?hotel:await repository.parent(domain,parentId,tx,lock);
  if(!parent||(domain==='QUARTO'&&(!hotel||String(parent.id_hotel)!==String(hotelId))))fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
  return {domain,parent,id:String(parentId),hotelId:domain==='HOTEL'?String(parentId):domain==='QUARTO'?String(parent.id_hotel):null,actor:current};
}
async function list(kind,params,user) {
  const resolved=await target(kind,params,user);
  const rows=await repository.photos(resolved.domain,resolved.id);
  return {items:rows.map(row=>photoDto(row,resolved.domain,resolved.parent)),limit:10,offset:0,hasMore:false,versao_recurso:Number(resolved.parent.versao)};
}
async function authorizedForRead(domain,parent,user) {
  if(!user)return false;
  const current=await repository.activeUser(user.id_usuario);
  if(!current||current.status!=='ATIVO')return false;
  if(current.tipo_usuario==='ADMIN')return true;
  if(domain==='GUIA')return current.tipo_usuario==='GUIA'&&String(parent.id_usuario)===String(current.id_usuario);
  const hotelId=domain==='HOTEL'?parent.id_hotel:parent.id_hotel;
  if(current.tipo_usuario==='GESTOR_HOSPEDAGEM'&&await repository.manager(current.id_usuario,hotelId))return true;
  // Somente solicitação própria; não usar IDs de conta fornecidos por HTTP.
  return ['CLIENTE','GESTOR_HOSPEDAGEM'].includes(current.tipo_usuario)&&await repository.ownUnlinkedApplication(current.id_usuario,hotelId);
}
async function parentIsPublic(domain,parent) {
  let isPublic=Boolean(parent)&&published(parent,domain);
  if (parent && await require('./restriction.service').blocked(domain==='GUIA'?'GUIA':'HOTEL',domain==='GUIA'?parent.id_guia:parent.id_hotel)) isPublic=false;
  if(parent&&domain==='QUARTO') { const hotel=await repository.parent('HOTEL',parent.id_hotel);isPublic=isPublic&&Boolean(hotel)&&published(hotel,'HOTEL'); }
  if(parent&&domain==='GUIA'&&parent.tipo_guia!=='EXTERNO') {
    const account=parent.id_usuario&&await repository.activeUser(parent.id_usuario);isPublic=isPublic&&account?.status==='ATIVO';
  }
  return Boolean(isPublic);
}
async function publicPhotos(domain,id) {
  const parent=await repository.parent(domain,id);
  if(!await parentIsPublic(domain,parent))fail(404,'NAO_ENCONTRADO','Cadastro nao encontrado');
  const rows=await repository.photos(domain,id);
  return {items:rows.filter(row=>row.storage_key).map(row=>photoDto(row,domain,parent)),limit:10,offset:0,hasMore:false};
}
async function read(domain,id,user,thumbnail=false) {
  const row=await repository.photo(domain,id);
  if(!row||!row.storage_key)fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
  const parent=await repository.parent(domain,row.parent_id);
  if(!parent)fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
  const isPublic=await parentIsPublic(domain,parent);
  if(!isPublic&&!await authorizedForRead(domain,parent,user))fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
  const filename=filePath(row.storage_key,thumbnail);
  try { await fs.access(filename); } catch { fail(404,'NAO_ENCONTRADO','Foto nao encontrada'); }
  return {filename,isPublic};
}
function signature(buffer) {
  if(buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
  if(buffer.length>=3&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255)return 'jpeg';
  if(buffer.length>=12&&buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')return 'webp';
  fail(415,'FORMATO_FOTO_INVALIDO','Envie uma imagem JPEG, PNG ou WebP valida');
}
async function processImage(file) {
  if(!file?.buffer||!file.buffer.length)fail(422,'FOTO_OBRIGATORIA','Selecione uma foto');
  if(file.buffer.length>maxBytes)fail(413,'FOTO_MUITO_GRANDE','A foto deve ter no maximo 5 MiB');
  const format=signature(file.buffer);
  const task=processing.then(async()=>{
    const sharp=require('sharp');
    let metadata,image,thumb;
    try {
      metadata=await sharp(file.buffer,{limitInputPixels:maxPixels,failOn:'error',animated:true}).metadata();
      // Mensagens especificas: "nao foi possivel ler" fica so para arquivo que de fato nao abre.
      if(metadata.format!==format||!metadata.width||!metadata.height)unreadable();
      if(metadata.width*metadata.height>maxPixels)tooManyPixels();
      if((metadata.pages||1)>1)fail(415,'FORMATO_FOTO_INVALIDO','Fotos animadas ou com varias paginas nao sao aceitas');
      image=await sharp(file.buffer,{limitInputPixels:maxPixels,failOn:'error'}).rotate()
        .resize({width:1920,height:1920,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer({resolveWithObject:true});
      thumb=await sharp(image.data,{limitInputPixels:maxPixels}).resize({width:480,height:480,fit:'inside',withoutEnlargement:true}).webp({quality:78}).toBuffer();
    } catch(error) {
      if(error instanceof ApiError)throw error;
      // O limite contra bomba de descompressao e aplicado pelo sharp ja na leitura do cabecalho.
      if(/pixel limit/i.test(error?.message||''))tooManyPixels();
      unreadable();
    }
    const key=randomUUID()+'.webp';
    await fs.mkdir(rootPath(),{recursive:true,mode:0o700});
    await fs.writeFile(filePath(key),image.data,{flag:'wx',mode:0o600});
    try { await fs.writeFile(filePath(key,true),thumb,{flag:'wx',mode:0o600}); }
    catch(error) { await fs.unlink(filePath(key)).catch(()=>{});throw error; }
    return {storage_key:key,mime_type:'image/webp',bytes:image.data.length,largura:image.info.width,altura:image.info.height};
  });
  processing=task.catch(()=>{});return task;
}
async function withAudit(kind,params,user,body,action,mutation) {
  let resolved;
  try {
    return await transaction.run(async tx=>{
      resolved=await target(kind,params,user,tx,true);context.setActor(resolved.actor);
      version(body.versao_esperada,resolved.parent);
      const value=await mutation(resolved,tx);
      await audit.record({event:resolved.domain+'_FOTO_'+action,entityId:resolved.id,hotelId:resolved.hotelId,safeChanges:{}},tx);
      return value;
    });
  } catch(error) {
    try {
      await audit.independent({event:(resolved?.domain||domainForKind(kind))+'_FOTO_'+action,entityId:resolved?.id??null,
        hotelId:resolved?.hotelId??null,result:[401,403,404].includes(error.status)?'NEGADO':'FALHA',reason:error.code||'ERRO_INTERNO'});
      context.failed.add(error);
    } catch { throw new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponivel; tente novamente mais tarde'); }
    throw error;
  }
}
function domainForKind(kind) { return kind.endsWith('Room')?'QUARTO':kind.endsWith('Guide')?'GUIA':'HOTEL'; }
async function upload(kind,params,user,input,file) {
  const body=parse(schemas.upload,input);
  const initial=await target(kind,params,user);version(body.versao_esperada,initial.parent);
  const processed=await processImage(file);
  try {
    return await withAudit(kind,params,user,body,'ADICIONADA',async(resolved,tx)=>{
      const rows=await repository.photos(resolved.domain,resolved.id,tx,true);
      if(rows.length>=10)fail(409,'LIMITE_FOTOS','Cada cadastro aceita ate 10 fotos');
      const id=await repository.insert(resolved.domain,resolved.id,{...processed,legenda:body.legenda,principal:rows.length===0,ordem:rows.length,criado_por:resolved.actor.id_usuario},tx);
      await repository.touch(resolved.domain,resolved.id,true,tx);
      const after=await repository.parent(resolved.domain,resolved.id,tx);
      return {foto:photoDto(await repository.photo(resolved.domain,id,tx),resolved.domain,after),versao_recurso:Number(after.versao)};
    });
  } catch(error) { await fs.unlink(filePath(processed.storage_key)).catch(()=>{});await fs.unlink(filePath(processed.storage_key,true)).catch(()=>{});throw error; }
}
async function patch(kind,params,user,input) {
  const body=parse(schemas.patch,input);
  return withAudit(kind,params,user,body,'ALTERADA',async(resolved,tx)=>{
    const rows=await repository.photos(resolved.domain,resolved.id,tx,true);
    const row=rows.find(photo=>String(photo.id)===String(params.photoId));
    if(!row)fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
    if(body.principal===false&&Boolean(row.principal))fail(422,'CAPA_OBRIGATORIA','Selecione outra foto como capa');
    if(body.principal===true)await repository.clearCovers(resolved.domain,resolved.id,tx);
    const remaining=rows.filter(photo=>String(photo.id)!==String(row.id));
    const place=body.ordem===undefined?Math.min(Number(row.ordem),remaining.length):Math.min(body.ordem,remaining.length);
    remaining.splice(place,0,row);
    for(let index=0;index<remaining.length;index++) {
      const current=remaining[index];
      await repository.update(resolved.domain,current.id,{...current,ordem:index,
        principal:String(current.id)===String(row.id)?(body.principal??Boolean(current.principal)):(body.principal?false:Boolean(current.principal)),
        legenda:String(current.id)===String(row.id)&&Object.hasOwn(body,'legenda')?body.legenda:current.legenda},tx);
    }
    await repository.touch(resolved.domain,resolved.id,true,tx);
    const after=await repository.parent(resolved.domain,resolved.id,tx);
    return {foto:photoDto(await repository.photo(resolved.domain,row.id,tx),resolved.domain,after),versao_recurso:Number(after.versao)};
  });
}
async function remove(kind,params,user,input) {
  const body=parse(schemas.remove,input);
  return withAudit(kind,params,user,body,'RETIRADA',async(resolved,tx)=>{
    const rows=await repository.photos(resolved.domain,resolved.id,tx,true);
    const row=rows.find(photo=>String(photo.id)===String(params.photoId));
    if(!row)fail(404,'NAO_ENCONTRADO','Foto nao encontrada');
    await repository.remove(resolved.domain,row.id,tx);
    const remaining=rows.filter(photo=>String(photo.id)!==String(row.id));
    const cover=remaining.find(photo=>Boolean(photo.principal))?.id??remaining[0]?.id;
    for(let index=0;index<remaining.length;index++)await repository.update(resolved.domain,remaining[index].id,{...remaining[index],ordem:index,principal:String(remaining[index].id)===String(cover)},tx);
    await repository.touch(resolved.domain,resolved.id,false,tx);
    return {message:'Foto removida',versao_recurso:Number(resolved.parent.versao)+1};
  });
}
module.exports={target,list,publicPhotos,read,upload,patch,remove,signature,processImage,filePath,published,photoDto,maxBytes,maxPixels};
