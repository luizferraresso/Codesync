'use strict';
const router=require('express').Router();
const multer=require('multer');
const {z}=require('zod');
const {requireAuth,optionalAuth}=require('../middlewares/auth');
const {asyncHandler,ApiError}=require('../utils/errors');
const validate=require('../middlewares/validate');
const {bigintId}=require('../validators/schemas');
const service=require('../services/media.service');
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:service.maxBytes,files:1,fields:3,parts:4,fieldSize:512}}).single('arquivo');
let inflight=0;
// Admitir antes de ler o multipart: no máximo 4 buffers de 5 MiB em memória.
function admission(_req,res,next) {
  if(inflight>=4)return next(new ApiError(429,'PROCESSAMENTO_OCUPADO','Aguarde o processamento das fotos e tente novamente'));
  inflight++;let released=false;
  const release=()=>{if(!released){released=true;inflight--;}};
  res.once('finish',release);res.once('close',release);next();
}
function multipart(req,res,next) {
  upload(req,res,error=>{
    if(!error)return next();
    return next(new ApiError(error.code==='LIMIT_FILE_SIZE'?413:422,error.code==='LIMIT_FILE_SIZE'?'FOTO_MUITO_GRANDE':'FOTO_INVALIDA',error.code==='LIMIT_FILE_SIZE'?'A foto deve ter no maximo 5 MiB':'Envie uma unica foto no campo arquivo'));
  });
}
const variants=[
  ['/guias/me/fotos','ownGuide',{}],
  ['/admin/guias/:guideId/fotos','adminGuide',{guideId:bigintId}],
  ['/minhas-hospedagens/:hotelId/fotos','managedHotel',{hotelId:bigintId}],
  ['/minhas-hospedagens/:hotelId/quartos/:roomId/fotos','managedRoom',{hotelId:bigintId,roomId:bigintId}],
  ['/solicitacoes-hospedagem/:applicationId/fotos','applicationHotel',{applicationId:bigintId}],
  ['/solicitacoes-hospedagem/:applicationId/quartos/:roomId/fotos','applicationRoom',{applicationId:bigintId,roomId:bigintId}]
];
for(const [prefix,kind,params] of variants) {
  const parent=validate(z.object(params).strict(),'params');
  const photo=validate(z.object({...params,photoId:bigintId}).strict(),'params');
  router.get(prefix,requireAuth,parent,asyncHandler(async(req,res)=>{
    res.set('Cache-Control','private, no-store');res.json({data:await service.list(kind,req.params,req.user)});
  }));
  router.post(prefix,requireAuth,parent,
    asyncHandler(async(req,_res,next)=>{await service.target(kind,req.params,req.user);next();}),admission,multipart,
    asyncHandler(async(req,res)=>res.status(201).json({data:await service.upload(kind,req.params,req.user,req.body,req.file)})));
  router.patch(prefix+'/:photoId',requireAuth,photo,asyncHandler(async(req,res)=>res.json({data:await service.patch(kind,req.params,req.user,req.body)})));
  router.delete(prefix+'/:photoId',requireAuth,photo,asyncHandler(async(req,res)=>res.json({data:await service.remove(kind,req.params,req.user,req.body)})));
}
for(const [prefix,domain,param] of [['hoteis','HOTEL','hotelId'],['quartos','QUARTO','roomId'],['guias','GUIA','guideId']]) {
  router.get('/'+prefix+'/:'+param+'/fotos',optionalAuth,validate(z.object({[param]:bigintId}).strict(),'params'),
    asyncHandler(async(req,res)=>{res.set('Cache-Control','no-store');res.json({data:await service.publicPhotos(domain,req.params[param])});}));
}
router.get(['/media/:domain/:photoId','/media/:domain/:photoId/thumbnail'],optionalAuth,
  validate(z.object({domain:z.enum(['HOTEL','QUARTO','GUIA']),photoId:bigintId}).strict(),'params'),
  asyncHandler(async(req,res,next)=>{
    const file=await service.read(req.params.domain,req.params.photoId,req.user,req.path.endsWith('/thumbnail'));
    res.set('Cache-Control',file.isPublic?'public, max-age=300':'private, no-store');
    res.set('X-Content-Type-Options','nosniff');res.type('image/webp');
    res.sendFile(file.filename,error=>{if(error&&!res.headersSent)next(new ApiError(404,'NAO_ENCONTRADO','Foto nao encontrada'));});
  }));
module.exports=router;
