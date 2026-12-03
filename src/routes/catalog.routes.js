'use strict';
const {z} = require('zod');
const validate = require('../middlewares/validate');
const s = require('../validators/schemas');
const ctrl = require('../controllers/catalog.controller');
const {requireAuth,optionalAuth,allowRoles} = require('../middlewares/auth');
module.exports = (resource) => {
  const router = require('express').Router();
  const c = ctrl(resource);
  const schemas = {
    hoteis:[s.hotelCreate,s.hotelPatch],
    quartos:[s.quartoCreate,s.quartoPatch],
    guias:[s.guiaCreate,s.guiaPatch]
  }[resource];
  if(resource==='hoteis') {
    // Busca (Onde, Quando, Quem) e sugestões de destino: públicas e só com hotéis publicados.
    const search = require('../services/search.service');
    const {asyncHandler,ApiError} = require('../utils/errors');
    const rateLimitModule = require('express-rate-limit');
    const rateLimit = rateLimitModule.rateLimit || rateLimitModule.default || rateLimitModule;
    const destinationsLimit = rateLimit({windowMs:60*1000,limit:60,standardHeaders:'draft-7',legacyHeaders:false,
      handler:(_req,_res,next)=>next(new ApiError(429,'MUITAS_BUSCAS','Muitas buscas em pouco tempo; aguarde um minuto'))});
    router.get('/',optionalAuth,validate(s.hotelSearch,'query'),asyncHandler(async(req,res)=>res.json({data:await search.list(req.user,req.query)})));
    router.get('/cidades',destinationsLimit,optionalAuth,validate(s.cityQuery,'query'),
      asyncHandler(async(req,res)=>res.json({data:await search.cities(req.user,req.query)})));
    router.get('/destinos',destinationsLimit,optionalAuth,validate(s.destinationQuery,'query'),
      asyncHandler(async(req,res)=>res.json({data:await search.destinations(req.user,req.query.q,req.query)})));
  } else router.get('/',optionalAuth,validate(s.pagination,'query'),c.list);
  if(resource==='guias')router.get('/me',requireAuth,allowRoles('GUIA'),
    require('../utils/errors').asyncHandler(async(req,res)=>res.json({data:await require('../services/catalog.service').me(req.user)})));
  router.get('/:id',optionalAuth,validate(z.object({id:s.bigintId}),'params'),c.get);
  router.post('/',requireAuth,validate(schemas[0]),c.create);
  router.patch('/:id',requireAuth,validate(z.object({id:s.bigintId}),'params'),validate(schemas[1]),c.patch);
  router.delete('/:id',requireAuth,validate(z.object({id:s.bigintId}),'params'),
    validate(z.object({versao_esperada:z.number().int().positive().max(2147483647).optional()}).strict()),c.remove);
  if(resource === 'hoteis') {
    const manager = require('../controllers/manager.controller');
    router.post('/:id/gestores',requireAuth,allowRoles('ADMIN'),
      validate(z.object({id:s.bigintId}),'params'),
      validate(s.managerAttach),manager.attach);
    router.delete('/:id/gestores/:usuarioId',requireAuth,allowRoles('ADMIN'),
      validate(z.object({id:s.bigintId,usuarioId:s.bigintId}),'params'),manager.detach);
  }
  return router;
};
