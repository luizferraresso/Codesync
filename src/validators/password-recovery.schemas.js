'use strict';
const {z}=require('zod');
const {password}=require('./schemas');
const request=z.object({email:z.string().trim().toLowerCase().email().max(190)}).strict();
const reset=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),nova:password,confirmacao:password}).strict()
  .refine(value=>value.nova===value.confirmacao,'As senhas devem ser iguais');
const key=z.string().uuid();
module.exports={request,reset,key};
