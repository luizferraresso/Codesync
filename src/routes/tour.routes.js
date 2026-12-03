'use strict';
// Contratação de guia (passeio). Montado em /api/v1 antes das rotas genéricas /guias/:id.
const router = require('express').Router();
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const validate = require('../middlewares/validate');
const { requireAuth } = require('../middlewares/auth');
const { asyncHandler, fail, ApiError } = require('../utils/errors');
const { bigintId, passeioCreate } = require('../validators/schemas');
const service = require('../services/tour.service');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function idempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (!key || !UUID.test(key)) fail(422, 'DADOS_INVALIDOS', 'Envie o cabecalho Idempotency-Key com um UUID');
  return key.toLowerCase();
}
const perUser = limit => rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => `passeio:${req.user.id_usuario}`,
  handler: (_req, _res, next) => next(new ApiError(429, 'MUITAS_TENTATIVAS', 'Muitas solicitacoes de passeio; aguarde um minuto e tente novamente')) });
const params = validate(z.object({ id: bigintId }).strict(), 'params');
const send = (status, fn) => asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.status(status).json({ data: await fn(req) });
});

// Cliente solicita um passeio; a reserva criada é consultada, paga e cancelada pelas rotas /reservas.
router.post('/passeios', requireAuth, perUser(10), validate(passeioCreate),
  send(201, req => service.request(req.user, req.body, idempotencyKey(req))));
// Área do guia: só as contratações do próprio guia.
router.get('/guias/me/contratacoes', requireAuth, send(200, req => service.listForGuide(req.user)));
router.post('/guias/me/contratacoes/:id/aceitar', requireAuth, perUser(30), params, send(200, req => service.accept(req.user, req.params.id)));
router.post('/guias/me/contratacoes/:id/recusar', requireAuth, perUser(30), params, send(200, req => service.refuse(req.user, req.params.id)));
router.post('/guias/me/contratacoes/:id/liberar', requireAuth, perUser(30), params, send(200, req => service.release(req.user, req.params.id)));
module.exports = router;
