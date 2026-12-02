'use strict';
const router = require('express').Router();
const { z } = require('zod');
const validate = require('../middlewares/validate');
const { bigintId } = require('../validators/schemas');
const { requireAuth } = require('../middlewares/auth');
const { asyncHandler } = require('../utils/errors');
const service = require('../services/favorite.service');
const params = validate(z.object({ hotelId: bigintId }), 'params');
// Preferência pessoal: cada conta lê e altera somente os próprios favoritos.
router.use(requireAuth);
router.get('/', asyncHandler(async (req, res) => res.json({ data: await service.list(req.user) })));
router.put('/:hotelId', params, asyncHandler(async (req, res) =>
  res.json({ data: await service.add(req.user, req.params.hotelId) })));
router.delete('/:hotelId', params, asyncHandler(async (req, res) =>
  res.json({ data: await service.remove(req.user, req.params.hotelId) })));
module.exports = router;
