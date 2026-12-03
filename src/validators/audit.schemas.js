'use strict';
const {z}=require('zod');
const catalog=require('../audit/catalog.json'),domains=require('../audit/domains');
const {bigintId}=require('./schemas');
const utc=z.string().max(32).refine(value=>{try{require('../services/domain-audit.service').utcTimestamp(value);return true;}catch{return false;}},'Informe data/hora UTC válida terminada em Z');
const uuid=z.string().uuid().transform(value=>value.toLowerCase());
const domain=z.enum(Object.keys(domains));
const result=z.enum(['SUCESSO','FALHA','NEGADO']);
const query=z.object({domain:domain.optional(),entityId:bigintId.optional(),event:z.enum([...catalog.events.map(event=>event.event),'LEGADO_PENDENTE']).optional(),
  result:result.optional(),userId:bigintId.optional(),hotelId:bigintId.optional(),requestId:uuid.optional(),from:utc.optional(),to:utc.optional(),
  limit:z.coerce.number().int().min(1).max(100).default(30),cursor:z.string().min(1).max(2048).optional()}).strict();
const params=z.object({domain,eventId:uuid}).strict();
const cursor=z.object({v:z.literal(1),time:utc,domain,eventId:uuid,from:utc,to:utc,fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
module.exports={query,params,cursor};
