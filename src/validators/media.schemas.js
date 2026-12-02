'use strict';
const {z} = require('zod');
const {bigintId} = require('./schemas');
const version = z.coerce.number().int().min(1).max(2147483647);
const upload = z.object({versao_esperada:version,legenda:z.string().trim().max(150).optional()}).strict();
const patch = z.object({versao_esperada:version,legenda:z.string().trim().max(150).nullable().optional(),
  principal:z.boolean().optional(),ordem:z.number().int().min(0).max(9).optional()}).strict()
  .refine(body=>Object.keys(body).length>1,'Informe uma alteracao');
const remove = z.object({versao_esperada:version}).strict();
const params = z.object({domain:z.enum(['HOTEL','QUARTO','GUIA']),photoId:bigintId}).strict();
module.exports={upload,patch,remove,params};
