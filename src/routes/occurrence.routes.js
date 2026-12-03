'use strict';
const r = require('express').Router();
const {z} = require('zod');
const s = require('../validators/schemas');
const validate = require('../middlewares/validate');
const {requireAuth,allowRoles} = require('../middlewares/auth');
const c = require('../controllers/occurrence.controller');
const {ApiError}=require('../utils/errors');
const sensitive=require('express-rate-limit')({windowMs:60000,limit:20,standardHeaders:'draft-7',legacyHeaders:false,
  keyGenerator:req=>`analise:${req.user.id_usuario}`,handler:(_req,_res,next)=>next(new ApiError(429,'MUITAS_TENTATIVAS','Aguarde um minuto para continuar'))});
r.use(requireAuth);
r.get('/',c.list);
r.get('/:id',validate(z.object({id:s.bigintId}),'params'),c.get);
r.post('/',validate(s.occurrenceCreate),c.create);
r.patch('/:id/analise',allowRoles('ADMIN'),sensitive,validate(z.object({id:s.bigintId}),'params'),validate(s.occurrenceReview),c.review);
module.exports=r;
