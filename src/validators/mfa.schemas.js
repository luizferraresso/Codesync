'use strict';
const {z}=require('zod');
const verify=z.object({
  challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code:z.string().trim().regex(/^[0-9]{6}$/)
}).strict();
module.exports={verify};
