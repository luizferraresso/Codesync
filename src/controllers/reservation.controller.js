'use strict';
const service = require('../services/reservation.service');
const checkout = require('../services/checkout.service');
const { asyncHandler, fail } = require('../utils/errors');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function idempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (!key || !UUID.test(key)) fail(422, 'DADOS_INVALIDOS', 'Envie o cabecalho Idempotency-Key com um UUID');
  return key.toLowerCase();
}
module.exports = {
  list: asyncHandler(async (req,res) => res.json({data:await service.list(req.user)})),
  get: asyncHandler(async (req,res) => res.json({data:await service.detail(req.user,req.params.id)})),
  history: asyncHandler(async (req,res) => {
    res.set('Cache-Control','no-store');
    res.json({data:await require('../services/reservation-history.service').read(req.user,req.params.id,req.query)});
  }),
  create: asyncHandler(async (req,res) => res.status(201).json({data:await service.create(req.user,req.body)})),
  patch: asyncHandler(async (req,res) => res.json({data:await service.patch(req.user,req.params.id,req.body)})),
  cancel: asyncHandler(async (req,res) => {
    // Confere o pagamento no Mercado Pago antes: aprovado confirma, link vencido sem pagamento libera.
    await checkout.settleBeforeCancel(req.user,req.params.id);
    res.json({data:await service.cancelPendingDraft(req.user,req.params.id)});
  }),
  checkout: asyncHandler(async (req,res) => {
    const key = idempotencyKey(req);
    res.set('Cache-Control','no-store');
    res.json({data:await checkout.startCheckout(req.user,req.params.id,key)});
  }),
  payment: asyncHandler(async (req,res) => {
    res.set('Cache-Control','no-store');
    res.json({data:await checkout.paymentStatus(req.user,req.params.id)});
  })
};
