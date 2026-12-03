
'use strict';

const pool = require('../config/database');
const transaction = require('../audit/transaction');
const audit = require('./domain-audit.service');
const { ApiError } = require('../utils/errors');

async function registrarConversa(
  idUsuario,
  mensagemCliente,
  resultadoBot,
  idAtendimentoExistente = null
) {
  return transaction.run(async conexao => {

    let idAtendimento;

    if (idAtendimentoExistente !== null) {
      // Bloqueia o registro enquanto verificamos a conversa
      const [atendimentos] = await conexao.execute(
        `SELECT id_atendimento
         FROM tb_atendimento
         WHERE id_atendimento = ?
           AND id_usuario = ?
           AND tipo = 'CHATBOT'
           AND status = 'ABERTO'
         FOR UPDATE`,
        [idAtendimentoExistente, idUsuario]
      );

      if (atendimentos.length === 0) {
        throw new ApiError(404, 'NAO_ENCONTRADO', 'Atendimento não encontrado ou indisponível.');
      }

      idAtendimento = idAtendimentoExistente;

    } else {
      // Primeira mensagem: cria um atendimento
      const [resultado] = await conexao.execute(
        `INSERT INTO tb_atendimento
         (id_usuario, tipo, assunto, status)
         VALUES (?, 'CHATBOT', ?, 'ABERTO')`,
        [idUsuario, resultadoBot.assunto || 'OUTROS']
      );

      idAtendimento = resultado.insertId;
      await audit.record({ event: 'ATENDIMENTO_CRIADO', entityId: idAtendimento, subjectId: idUsuario,
        safeChanges: { status: { after: 'ABERTO' }, id_usuario: { after: idUsuario } } }, conexao);
    }

    // Registra a mensagem do cliente
    const [cliente] = await conexao.execute(
      `INSERT INTO tb_mensagem
       (id_atendimento, id_status_mensagem, remetente,
        id_usuario_remetente, conteudo, origem)
       VALUES (?, 1, 'CLIENTE', ?, ?, 'WEB')`,
      [idAtendimento, idUsuario, mensagemCliente]
    );

    // Registra a resposta do chatbot
    const [bot] = await conexao.execute(
      `INSERT INTO tb_mensagem
       (id_atendimento, id_status_mensagem, remetente,
        id_usuario_remetente, conteudo, origem)
       VALUES (?, 1, 'BOT', NULL, ?, ?)`,
      [
        idAtendimento,
        resultadoBot.resposta,
        resultadoBot.modo === 'deepseek' ? 'DEEPSEEK' : 'SAC'
      ]
    );

    // A auditoria registra somente identificadores e status, nunca o texto do chat.
    for (const mensagem of [cliente, bot]) {
      await audit.record({ event: 'MENSAGEM_CRIADO', entityId: mensagem.insertId, subjectId: idUsuario,
        safeChanges: { id_atendimento: { after: idAtendimento }, id_status_mensagem: { after: 1 } } }, conexao);
    }
    return idAtendimento;
  });
}


async function buscarHistorico(idUsuario, idAtendimento) {
  // Verifica se o atendimento pertence ao usuário autenticado
  const [atendimentos] = await pool.execute(
    `SELECT id_atendimento, assunto, status, data_inicio
     FROM tb_atendimento
     WHERE id_atendimento = ?
       AND id_usuario = ?
       AND tipo = 'CHATBOT'`,
    [idAtendimento, idUsuario]
  );

  if (atendimentos.length === 0) {
    return null;
  }

  // Busca todas as mensagens do atendimento
  const [mensagens] = await pool.execute(
    `SELECT id_mensagem, remetente, conteudo, origem, data_hora
     FROM tb_mensagem
     WHERE id_atendimento = ?
     ORDER BY data_hora ASC, id_mensagem ASC`,
    [idAtendimento]
  );

  return {
    atendimento: atendimentos[0],
    mensagens
  };
}

module.exports = { registrarConversa, buscarHistorico };
