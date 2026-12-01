'use strict';
const {z}=require('zod');
const {bigintId}=require('./schemas');
const {query:domainQuery}=require('./audit.schemas');
const query=z.object({
  from:domainQuery.shape.from, to:domainQuery.shape.to,
  id:bigintId.optional(),userId:bigintId.optional(),
  result:z.enum(['SUCESSO','FALHA','NEGADO']).optional(),
  classification:z.enum(['IMPORTADO','NAO_MAPEADO','PENDENTE']).optional(),
  limit:z.coerce.number().int().min(1).max(100).default(30),
  cursor:z.string().min(1).max(2048).optional()
}).strict();
module.exports={query,params:z.object({id:bigintId}).strict(),cursor:z.object({
  v:z.literal(1),kind:z.literal('legacy-archive'),highWatermark:bigintId,
  beforeId:bigintId,fingerprint:z.string().regex(/^[a-f0-9]{64}$/)
}).strict()};
