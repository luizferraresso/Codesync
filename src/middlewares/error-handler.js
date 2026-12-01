'use strict';
const { ApiError } = require('../utils/errors');
const logger = require('../utils/logger');
module.exports = async (err, req, res, _next) => {
  if (res.headersSent) return;
  let response = err instanceof ApiError ? err : new ApiError(500,'ERRO_INTERNO','Erro interno do servidor');
  if (err.type === 'entity.too.large') response = new ApiError(413,'CORPO_MUITO_GRANDE','Corpo da requisicao excede 100kb');
  if (err.code === 'ER_DUP_ENTRY') response = new ApiError(409,'DUPLICADO','Registro duplicado');
  if (err.code === 'ER_NO_REFERENCED_ROW_2') response = new ApiError(422,'REFERENCIA_INVALIDA','Relacionamento inexistente');
  if (err.code === 'ER_ROW_IS_REFERENCED_2') response = new ApiError(409,'VINCULO_EXISTENTE','Registro vinculado a outro');
  if (['ER_CHECK_CONSTRAINT_VIOLATED','ER_TRUNCATED_WRONG_VALUE_FOR_FIELD','ER_WARN_DATA_OUT_OF_RANGE','ER_DATA_TOO_LONG'].includes(err.code)) response = new ApiError(422,'RESTRICAO_BANCO','Dados incompatíveis com restrição');
  const context = require('../audit/context');
  const ctx = context.get();
  if (response.status >= 500) logger.error('request_failed', { request_id: ctx.requestId });
  res.locals.auditErrorCode = err instanceof ApiError ? err.auditCode : response.code;
  if (!context.failed.has(err)) {
    try {
      await require('../services/domain-audit.service').independent({event:'REQUISICAO_RECUSADA',
        result:[401,403].includes(response.status)?'NEGADO':'FALHA',
        reason:res.locals.auditInvalidDocument==='cpf'?'CPF_INVALIDO':res.locals.auditInvalidDocument==='cnpj'?'CNPJ_INVALIDO':res.locals.auditErrorCode,
        httpStatus:response.status});
    } catch {
      response=new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponivel; tente novamente mais tarde');
    }
  }
  res.status(response.status).json({ error: { code: response.code, message: response.message } });
};
