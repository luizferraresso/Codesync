'use strict';
const context=require('../audit/context');
const routes=require('../audit/catalog.json').routes.map(route=>({...route,
  pattern:new RegExp('^'+route.url.replace(/:[a-zA-Z]+/g,'[0-9]+')+'/?$')}));
// Sucessos pertencem aos serviços. Falhas HTTP são aguardadas no error-handler.
module.exports=(req,res,next)=>context.run({method:req.method,
  routeTemplate:routes.find(route=>route.method===req.method && route.pattern.test(req.path))?.url},()=>{
  res.setHeader('X-Request-Id',context.get().requestId);
  next();
});
