'use strict';
const express = require('express');
const { enviarMensagem } = require('../services/deepseek.service');
const { buscarHoteis } = require('../services/chatbot-database.service');
const rateLimitModule = require('express-rate-limit');
const rateLimit = rateLimitModule.rateLimit || rateLimitModule.default || rateLimitModule;
const { requireAuth } = require('../middlewares/auth');
const { ApiError, asyncHandler } = require('../utils/errors');
const { registrarConversa, buscarHistorico } = require('../services/sac-atendimento.service');
const context = require('../services/sac-context.service');
const router = express.Router();
const limiteSac = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'MUITAS_TENTATIVAS', 'Muitas mensagens. Aguarde um minuto.')) });
const validId = id => Number.isSafeInteger(id) && id > 0;
router.use(requireAuth, (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
router.post('/mensagem', limiteSac, asyncHandler(async (req, res) => {
  const { mensagem, id_atendimento = null, busca } = req.body || {};
  if (typeof mensagem !== 'string' || !mensagem.trim() || mensagem.length > 2000)
    throw new ApiError(400, 'DADOS_INVALIDOS', 'Informe uma mensagem válida.');
  if (id_atendimento !== null && !validId(id_atendimento))
    throw new ApiError(400, 'DADOS_INVALIDOS', 'ID de atendimento inválido.');
  const idUsuario = req.user.id_usuario;
  let historico = [];
  if (id_atendimento !== null) {
    const anterior = await buscarHistorico(idUsuario, id_atendimento);
    if (!anterior || anterior.atendimento.status !== 'ABERTO')
      throw new ApiError(404, 'NAO_ENCONTRADO', 'Atendimento não encontrado ou indisponível.');
    historico = anterior.mensagens;
  }
  let resultado = busca !== undefined ? await context.searchReply(busca) : await context.reservationReply(req.user, mensagem);
  if (!resultado) {
    const hotelIntent = /hotel|hotéis|hoteis|hospedag|diária|diaria|barat|pousada/i.test(mensagem);
    const hoteis = hotelIntent ? await buscarHoteis() : [];
    const publicHistory = historico.filter((item, index) => !String(item.conteudo).startsWith('Situação registrada agora:') && !String(historico[index + 1]?.conteudo).startsWith('Situação registrada agora:'));
    resultado = await enviarMensagem(mensagem.trim(), publicHistory, hoteis);
    resultado.searchRequested = hotelIntent;
    resultado.actions = context.actionsFor(mensagem);
  }
  const idAtendimento = await registrarConversa(idUsuario, mensagem.trim(), resultado, id_atendimento);
  res.json({ id_atendimento: idAtendimento, ...resultado });
}));
router.get('/atendimentos/:id/historico', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!validId(id)) throw new ApiError(400, 'DADOS_INVALIDOS', 'ID de atendimento inválido.');
  const historico = await buscarHistorico(req.user.id_usuario, id);
  if (!historico) throw new ApiError(404, 'NAO_ENCONTRADO', 'Atendimento não encontrado.');
  res.json(historico);
}));
router.get('/hoteis', asyncHandler(async (req, res) => {
  const cidade = req.query.cidade || null;
  if (cidade !== null && (typeof cidade !== 'string' || cidade.length > 100))
    throw new ApiError(400, 'DADOS_INVALIDOS', 'Cidade inválida.');
  const hoteis = await buscarHoteis(cidade);
  res.json({ total: hoteis.length, hoteis });
}));
module.exports = router;
