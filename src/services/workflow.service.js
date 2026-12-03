'use strict';
const context = require('../audit/context');
const transaction = require('../audit/transaction');
const audit = require('./domain-audit.service');
const restrictions = require('./restriction.service');
const { fail, ApiError } = require('../utils/errors');
const same = (a,b) => String(a) === String(b);
async function admin(user, tx) {
  const [[actor]] = await tx.execute('SELECT id_usuario,tipo_usuario,status FROM tb_usuario WHERE id_usuario=? FOR SHARE',[user.id_usuario]);
  if (!actor || actor.tipo_usuario!=='ADMIN' || actor.status!=='ATIVO') fail(403,'ACESSO_NEGADO','Decisao exige administrador ativo');
  return actor;
}
async function mutate(user, event, entityId, fn, exclusive = false) {
  const execute = async () => {
    context.setActor(user);
    try {
      return await transaction.run(async tx => {
        await restrictions.guard(tx,exclusive);
        return fn(tx, async (changes={}, id=entityId) => audit.record({event,entityId:String(id),safeChanges:changes},tx));
      });
    } catch (error) {
      try { await audit.independent({event,entityId:entityId||null,result:[401,403,404].includes(error.status)?'NEGADO':'FALHA',reason:error.code}); context.failed.add(error); }
      catch { const e = new ApiError(503,'AUDITORIA_INDISPONIVEL','Auditoria indisponivel; tente novamente'); context.failed.add(e); throw e; }
      throw error;
    }
  };
  return context.get().operationId ? execute() : context.run({},execute);
}
function version(row, expected) {
  if (!Number.isInteger(expected) || expected<1) fail(422,'VERSAO_OBRIGATORIA','Informe a versao esperada');
  if (Number(row.versao)!==expected) fail(409,'VERSAO_DESATUALIZADA','Registro alterado; atualize a tela');
}
async function noSelfDecision(user, occurrence, tx) {
  if (same(occurrence.id_usuario,user.id_usuario) || same(occurrence.id_usuario_alvo,user.id_usuario))
    fail(403,'CONFLITO_INTERESSE','Outro administrador deve decidir este caso');
  if (occurrence.tipo_alvo==='GUIA') {
    const [own] = await tx.execute('SELECT 1 FROM tb_guia WHERE id_guia=? AND id_usuario=?',[occurrence.id_guia_alvo,user.id_usuario]);
    if (own.length) fail(403,'CONFLITO_INTERESSE','Outro administrador deve decidir este caso');
  }
  if (occurrence.tipo_alvo==='HOTEL') {
    const [own] = await tx.execute('SELECT 1 FROM tb_admin_hotel WHERE id_hotel=? AND id_usuario=? AND ativo=1',[occurrence.id_hotel_alvo,user.id_usuario]);
    if (own.length) fail(403,'CONFLITO_INTERESSE','Outro administrador deve decidir este caso');
  }
}
module.exports = { mutate, admin, version, noSelfDecision, same };
