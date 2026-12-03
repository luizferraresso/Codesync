'use strict';

const pool = require('../config/database');
const repository = require('../repositories/guide-approval.repository');
const { fail } = require('../utils/errors');

async function listPending(pagination = { limit: 100, offset: 0 }) {
  return repository.listPending(pagination);
}

async function get(id) {
  const row=await repository.find(id);
  if (!row) {
    fail(404, 'NAO_ENCONTRADO', 'Guia nao encontrado');
  }

  return row;
}

async function decide(user, id, decision, reason = null) {
  if (!['APROVADO', 'REPROVADO'].includes(decision)) {
    fail(422, 'DADOS_INVALIDOS', 'Decisao administrativa invalida');
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const guide=await repository.find(id,connection,true);
    if (!guide) {
      fail(404, 'NAO_ENCONTRADO', 'Guia nao encontrado');
    }

    // Schema005 usa o fluxo profissional central, que também verifica fotos,
    // completude, versão e idempotência. A rota antiga não pode contorná-lo.
    if(guide.versao!==undefined)fail(409,'FLUXO_ATUALIZADO','Use a decisao da fila de cadastros profissional');
    if (guide.status_aprovacao !== 'PENDENTE') {
      fail(409, 'STATUS_INVALIDO', 'Este cadastro ja recebeu uma decisao');
    }

    await repository.decide(id,decision,decision==='REPROVADO'?reason:null,connection,guide.versao,user.id_usuario);
    const updated=await repository.find(id,connection);

    await connection.commit();

    return updated;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function approve(user, id) {
  return decide(user, id, 'APROVADO');
}

async function reject(user, id, reason) {
  return decide(user, id, 'REPROVADO', reason);
}

const {wrap}=require('../audit/mutation');
module.exports = {
  listPending,
  get,
  approve:wrap(approve,(user,id)=>({event:'GUIA_APROVACAO',actor:user,beforeId:id})),
  reject:wrap(reject,(user,id)=>({event:'GUIA_REPROVACAO',actor:user,beforeId:id}))
};
