
'use strict';

const router = require('express').Router();
const rateLimit = require('express-rate-limit');

const validate = require('../middlewares/validate');
const schemas = require('../validators/schemas');
const ctrl = require('../controllers/auth.controller');
const { requireAuth } = require('../middlewares/auth');

const tooMany = (_req,_res,next) => next(new (require('../utils/errors').ApiError)(429,'MUITAS_TENTATIVAS','Tente novamente mais tarde'));
const limiter = (limit, keyGenerator) => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false, handler: tooMany,
  ...(keyGenerator ? { keyGenerator } : {})
});
// Cada fluxo tem o próprio contador. Com o login em duas etapas, um contador único por IP
// bloqueava turmas inteiras atrás do mesmo Wi-Fi (NAT) depois de poucos logins.
const registerLimiter = limiter(15);
// Senha: 10 tentativas por conta e IP; um teto amplo por IP ainda freia varredura de contas.
const loginIpLimiter = limiter(100);
const loginAccountLimiter = limiter(10, req =>
  `${req.ip}|${String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254)}`);
// Código: a força bruta já é barrada no banco (5 erros por desafio, código de uso único).
const verifyLimiter = limiter(100);

// Cadastro também responde se um e-mail ou CPF já existe (de forma genérica): limite por hora
// para dificultar a varredura de contas.
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req,_res,next) => next(new (require('../utils/errors').ApiError)(429,'MUITAS_TENTATIVAS','Tente novamente mais tarde'))
});

router.post(
  '/register',
  registrationLimiter,
  registerLimiter,
  validate(schemas.registration),
  ctrl.register
);

router.post(
  '/register/guide',
  registrationLimiter,
  registerLimiter,
  validate(schemas.guideRegistration),
  ctrl.registerGuide
);

router.post(
  '/login',
  loginIpLimiter,
  loginAccountLimiter,
  validate(schemas.login),
  ctrl.login
);

router.post(
  '/verify-2fa',
  verifyLimiter,
  validate(require('../validators/mfa.schemas').verify),
  ctrl.verifyMfa
);

router.patch(
  '/password',
  requireAuth,
  validate(schemas.passwordPatch),
  ctrl.changePassword
);

module.exports = router;
