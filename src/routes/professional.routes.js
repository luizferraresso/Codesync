'use strict';
// Áreas profissionais (P4/P5/P6). Montado em /api/v1 ANTES das rotas genéricas do catálogo,
// para que /guias/me não seja interpretado como /guias/:id.
const router = require('express').Router();
const { z } = require('zod');
const validate = require('../middlewares/validate');
const { requireAuth } = require('../middlewares/auth');
const { asyncHandler } = require('../utils/errors');
const { bigintId } = require('../validators/schemas');
const schema = require('../validators/professional.schemas');
const service = require('../services/professional-workflow.service');
const hotelReservations = require('../services/hotel-reservations.service');

const blank = value => (value === '' ? undefined : value);
const page = schema.page;
const queue = z.object({
  limit: schema.page.shape.limit,
  offset: schema.page.shape.offset,
  tipo: z.preprocess(blank, z.enum(['HOTEL', 'GUIA']).optional()),
  estado: z.preprocess(blank, z.enum(['RASCUNHO', 'ENVIADA', 'APROVADA', 'REPROVADA']).optional())
}).strict();
const params = shape => validate(z.object(shape).strict(), 'params');
const key = req => req.get('Idempotency-Key');
const send = (status = 200) => fn => asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.status(status).json({ data: await fn(req) });
});

// Solicitação de nova hospedagem (CLIENTE, GESTOR ou ADMIN; o serviço confere o perfil).
router.get('/solicitacoes-hospedagem', requireAuth, validate(page, 'query'),
  send()(req => service.listApplications(req.user, req.query)));
router.post('/solicitacoes-hospedagem', requireAuth,
  send(201)(req => service.newApplication(req.user, req.body)));
router.get('/solicitacoes-hospedagem/:applicationId', requireAuth, params({ applicationId: bigintId }),
  send()(req => service.getApplication(req.user, req.params.applicationId)));
router.patch('/solicitacoes-hospedagem/:applicationId', requireAuth, params({ applicationId: bigintId }),
  send()(req => service.patchApplication(req.user, req.params.applicationId, req.body)));
router.post('/solicitacoes-hospedagem/:applicationId/quartos', requireAuth, params({ applicationId: bigintId }),
  send(201)(req => service.createRoom(req.user, req.params.applicationId, req.body, true)));
router.patch('/solicitacoes-hospedagem/:applicationId/quartos/:roomId', requireAuth,
  params({ applicationId: bigintId, roomId: bigintId }),
  send()(req => service.patchRoom(req.user, req.params.applicationId, req.params.roomId, req.body, true)));
router.post('/solicitacoes-hospedagem/:applicationId/enviar', requireAuth, params({ applicationId: bigintId }),
  send()(req => service.submitHotel(req.user, req.params.applicationId, req.body, key(req), true)));

// Hospedagens com vínculo ativo do gestor (ADMIN acessa todas).
router.get('/minhas-hospedagens', requireAuth, validate(page, 'query'),
  send()(req => service.listHotels(req.user, req.query)));
router.get('/minhas-hospedagens/:hotelId', requireAuth, params({ hotelId: bigintId }),
  send()(req => service.getHotel(req.user, req.params.hotelId)));
router.patch('/minhas-hospedagens/:hotelId/dados', requireAuth, params({ hotelId: bigintId }),
  send()(req => service.patchHotel(req.user, req.params.hotelId, req.body)));
// Reservas do hotel (somente leitura): gestor vinculado ou ADMIN; contatos do hóspede só nas pagas.
router.get('/minhas-hospedagens/:hotelId/reservas', requireAuth, params({ hotelId: bigintId }),
  send()(req => hotelReservations.list(req.user, req.params.hotelId, req.query)));
router.get('/minhas-hospedagens/:hotelId/quartos', requireAuth, params({ hotelId: bigintId }), validate(page, 'query'),
  send()(req => service.listRooms(req.user, req.params.hotelId, req.query)));
router.post('/minhas-hospedagens/:hotelId/quartos', requireAuth, params({ hotelId: bigintId }),
  send(201)(req => service.createRoom(req.user, req.params.hotelId, req.body)));
router.patch('/minhas-hospedagens/:hotelId/quartos/:roomId', requireAuth, params({ hotelId: bigintId, roomId: bigintId }),
  send()(req => service.patchRoom(req.user, req.params.hotelId, req.params.roomId, req.body)));
router.post('/minhas-hospedagens/:hotelId/enviar', requireAuth, params({ hotelId: bigintId }),
  send()(req => service.submitHotel(req.user, req.params.hotelId, req.body, key(req))));

// Ficha do próprio guia. GET /guias/me continua na rota do catálogo.
router.patch('/guias/me', requireAuth,
  send()(req => service.patchGuide(req.user, req.body)));
router.post('/guias/me/enviar', requireAuth,
  send()(req => service.submitGuide(req.user, req.body, key(req))));

// Fila e decisão administrativa.
const domain = { domain: z.enum(['HOTEL', 'GUIA']), recordId: bigintId };
router.get('/admin/cadastros', requireAuth, validate(queue, 'query'),
  send()(req => service.queue(req.user, req.query)));
router.get('/admin/cadastros/:domain/:recordId', requireAuth, params(domain),
  send()(req => service.adminDetail(req.user, req.params.domain, req.params.recordId)));
router.patch('/admin/cadastros/:domain/:recordId', requireAuth, params(domain),
  send()(req => service.adminPatch(req.user, req.params.domain, req.params.recordId, req.body)));
router.post('/admin/cadastros/:domain/:recordId/decisao', requireAuth, params(domain),
  send()(req => service.decide(req.user, req.params.domain, req.params.recordId, req.body, key(req))));

module.exports = router;
