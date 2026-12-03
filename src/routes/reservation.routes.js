'use strict';
const r = require('express').Router();
const {z} = require('zod');
const s = require('../validators/schemas');
const validate = require('../middlewares/validate');
const {requireAuth} = require('../middlewares/auth');
const c = require('../controllers/reservation.controller');
const rateLimit = require('express-rate-limit');
const {ApiError} = require('../utils/errors');
r.use(requireAuth);
// Cada consulta de pagamento chama o Mercado Pago com o token do grupo: limite por conta.
const perUser = limit => rateLimit({windowMs:60*1000,limit,standardHeaders:'draft-7',legacyHeaders:false,
  keyGenerator:req => `usuario:${req.user.id_usuario}`,
  handler:(_req,_res,next) => next(new ApiError(429,'MUITAS_TENTATIVAS','Muitas operacoes de pagamento; aguarde um minuto e tente novamente'))});
const checkoutLimit = perUser(10), paymentLimit = perUser(30);
// Reserva pendente segura o quarto por 1 hora: limita a criação para ninguém bloquear um hotel inteiro.
const createLimit = rateLimit({windowMs:60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,
  keyGenerator:req => `reserva:${req.user.id_usuario}`,
  handler:(_req,_res,next) => next(new ApiError(429,'MUITAS_RESERVAS','Muitas reservas em pouco tempo; aguarde um minuto e tente novamente'))});
r.get('/',c.list);
r.get('/:id',validate(z.object({id:s.bigintId}),'params'),c.get);
r.get('/:id/historico',validate(z.object({id:s.bigintId}),'params'),c.history);
r.post('/',createLimit,validate(s.reservaCreate),c.create);
r.patch('/:id',validate(z.object({id:s.bigintId}),'params'),validate(s.reservaPatch),c.patch);
r.delete('/:id',paymentLimit,validate(z.object({id:s.bigintId}),'params'),c.cancel);
// Pagamento pelo Checkout Pro: o titular inicia; titular ou ADMIN consulta o estado conferido.
r.post('/:id/checkout',checkoutLimit,validate(z.object({id:s.bigintId}),'params'),c.checkout);
r.get('/:id/pagamento',paymentLimit,validate(z.object({id:s.bigintId}),'params'),c.payment);
module.exports=r;
