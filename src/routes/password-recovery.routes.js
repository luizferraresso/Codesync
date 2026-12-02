'use strict';
const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const env=require('../config/env');
const {ApiError,asyncHandler}=require('../utils/errors');
const service=require('../services/password-recovery.service');
function enabled(_req,_res,next) {
  if(env.PASSWORD_RESET_ENABLED!==true)return next(new ApiError(503,'RECUPERACAO_DESABILITADA','A recuperacao por email esta temporariamente indisponivel'));
  next();
}
const limiter=limit=>rateLimit({windowMs:15*60*1000,limit,standardHeaders:'draft-7',legacyHeaders:false,
  handler:(_req,_res,next)=>next(new ApiError(429,'MUITAS_TENTATIVAS','Tente novamente mais tarde'))});
router.post('/forgot-password',enabled,limiter(5),asyncHandler(async(req,res)=>{
  const started=Date.now();
  const data=await service.requestRecovery(req.body);
  const delay=500-(Date.now()-started);
  if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
  res.status(202).json({data});
}));
router.post('/reset-password',enabled,limiter(10),asyncHandler(async(req,res)=>res.json({data:await service.resetPassword(req.body,req.get('Idempotency-Key'))})));
module.exports=router;
