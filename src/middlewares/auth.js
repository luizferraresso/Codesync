'use strict';
const { asyncHandler, fail } = require('../utils/errors');
const { verifyToken } = require('../utils/security');
const users = require('../repositories/user.repository');
const env = require('../config/env');
const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  if (!/^Bearer\s+\S+$/i.test(header)) fail(401,'NAO_AUTENTICADO','Token Bearer necessario');
  let claims;
  try { claims = verifyToken(header.replace(/^Bearer\s+/i,'')); }
  catch { fail(401,'TOKEN_INVALIDO','Token ausente, invalido ou expirado'); }
  const localPasswordSession = env.MFA_ENABLED === false && claims.mfa === false;
  if (!/^\d+$/.test(String(claims.sub)) || (claims.mfa !== 'email' && !localPasswordSession)) fail(401,'TOKEN_INVALIDO','Entre novamente e confirme o segundo fator');
  const user = await users.byId(claims.sub,true);
  if (!user || user.status !== 'ATIVO') fail(401,'USUARIO_INATIVO','Conta indisponivel');
  if (!Number.isInteger(claims.sv) || claims.sv !== Number(user.token_version || 0))
    fail(401,'SESSAO_REVOGADA','Senha alterada; autentique novamente');
  const {token_version, ...profile} = user;
  req.user = profile; // papel vem sempre do banco, nao do token
  require('../audit/context').setActor(profile);
  next();
});
const allowRoles = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new Error('Middleware de autenticacao ausente'));
  if (!roles.includes(req.user.tipo_usuario)) fail(403,'ACESSO_NEGADO','Perfil sem permissao');
  next();
};
module.exports = { requireAuth, allowRoles };
// Rotas de consulta publica podem identificar admins se houver token valido.
const optionalAuth = (req,res,next) => req.headers.authorization ? requireAuth(req,res,next) : next();
module.exports.optionalAuth = optionalAuth;
