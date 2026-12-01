
'use strict';

const router = require('express').Router();
const rateLimit = require('express-rate-limit');

const validate = require('../middlewares/validate');
const schemas = require('../validators/schemas');
const ctrl = require('../controllers/auth.controller');
const { requireAuth } = require('../middlewares/auth');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req,_res,next) => next(new (require('../utils/errors').ApiError)(429,'MUITAS_TENTATIVAS','Tente novamente mais tarde')),
  message: {
    error: {
      code: 'MUITAS_TENTATIVAS',
      message: 'Tente novamente mais tarde'
    }
  }
});

router.post(
  '/register',
  authLimiter,
  validate(schemas.registration),
  ctrl.register
);

router.post(
  '/register/guide',
  authLimiter,
  validate(schemas.guideRegistration),
  ctrl.registerGuide
);

router.post(
  '/login',
  authLimiter,
  validate(schemas.login),
  ctrl.login
);

router.patch(
  '/password',
  requireAuth,
  validate(schemas.passwordPatch),
  ctrl.changePassword
);

module.exports = router;
