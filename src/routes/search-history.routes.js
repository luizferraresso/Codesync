'use strict';
const router = require('express').Router();
const rateLimitModule = require('express-rate-limit');
const rateLimit = rateLimitModule.rateLimit || rateLimitModule.default || rateLimitModule;
const validate = require('../middlewares/validate');
const { searchHistoryCreate } = require('../validators/schemas');
const { requireAuth } = require('../middlewares/auth');
const { asyncHandler, ApiError } = require('../utils/errors');
const service = require('../services/search-history.service');
// Histórico pessoal: cada conta lê, grava e apaga somente as próprias buscas.
router.use(requireAuth);
const perUser = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => `pesquisa:${req.user.id_usuario}`,
  handler: (_req, _res, next) => next(new ApiError(429, 'MUITAS_BUSCAS', 'Muitas buscas em pouco tempo; aguarde um minuto')) });
router.get('/', asyncHandler(async (req, res) => res.json({ data: await service.list(req.user) })));
router.post('/', perUser, validate(searchHistoryCreate), asyncHandler(async (req, res) =>
  res.status(201).json({ data: await service.save(req.user, req.body) })));
router.delete('/', perUser, asyncHandler(async (req, res) => res.json({ data: await service.clear(req.user) })));
module.exports = router;
