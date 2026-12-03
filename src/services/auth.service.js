
'use strict';

const users = require('../repositories/user.repository');
const pool = require('../config/database');
const sql = require('../repositories/sql.repository');
const env = require('../config/env');

const {
  hashPassword,
  verifyPassword
} = require('../utils/security');

const { fail } = require('../utils/errors');

// Resposta pública única para e-mail ou CPF já usados: não revela qual dado existe.
// O motivo exato fica só na auditoria (auditCode) e na resposta ao ADMIN que cadastra equipe.
const DUPLICATE_MESSAGE = 'Nao foi possivel concluir o cadastro com estes dados. Se voce ja tem conta, entre ou recupere a senha.';
function duplicate(reason, detailed = false) {
  if (detailed) fail(409, reason, reason === 'EMAIL_CADASTRADO' ? 'Email ja cadastrado' : 'CPF ja cadastrado');
  fail(409, 'CADASTRO_INDISPONIVEL', DUPLICATE_MESSAGE, reason);
}

async function register(data, role = 'CLIENTE', detailed = false) {
  const registered = await users.byEmail(data.email);

  if (registered) {
    duplicate('EMAIL_CADASTRADO', detailed);
  }

  const parsedCpf = require('../validators/schemas').cpf.safeParse(data.cpf);

  if (!parsedCpf.success) {
    fail(422, 'CPF_INVALIDO', 'CPF invalido ou ausente');
  }

  const cpf = parsedCpf.data;

  if (await users.byCpf(cpf)) {
    duplicate('CPF_CADASTRADO', detailed);
  }

  const hash = await hashPassword(data.senha);

  const id = await users.create({
    nome: data.nome,
    email: data.email,
    cpf,
    senha_hash: hash,
    telefone: data.telefone ?? null,
    data_nascimento: data.data_nascimento ?? null,
    tipo_usuario: role
  });

  return users.byId(id);
}

async function registerGuide(data) {
  const registered = await users.byEmail(data.email);

  if (registered) {
    duplicate('EMAIL_CADASTRADO');
  }

  const parsedCpf = require('../validators/schemas').cpf.safeParse(data.cpf);

  if (!parsedCpf.success) {
    fail(422, 'CPF_INVALIDO', 'CPF invalido ou ausente');
  }

  const cpf = parsedCpf.data;

  if (await users.byCpf(cpf)) {
    duplicate('CPF_CADASTRADO');
  }

  const senhaHash = await hashPassword(data.senha);
  const connection = await pool.getConnection();

  let idUsuario;

  try {
    await connection.beginTransaction();

    idUsuario = await sql.create('tb_usuario', {
      nome: data.nome,
      email: data.email,
      cpf,
      senha_hash: senhaHash,
      telefone: data.telefone ?? null,
      data_nascimento: data.data_nascimento ?? null,
      tipo_usuario: 'GUIA'
    }, connection);

    await sql.create('tb_guia', {
      id_usuario: idUsuario,
      id_hotel: null,
      nome: data.nome,
      email: data.email,
      telefone: data.telefone ?? null,
      tipo_guia: 'INTERNO',
      descricao: data.descricao ?? null,
      especialidade: data.especialidade ?? null,
      area_atuacao: data.area_atuacao ?? null,
      servicos_oferecidos: data.servicos_oferecidos ?? null,
      status_aprovacao: 'PENDENTE',
      status: 'ATIVO'
    }, connection);

    await connection.commit();
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // Mantém o erro original caso o rollback também falhe.
    }

    if (error?.code === 'ER_DUP_ENTRY') {
      fail(409, 'CADASTRO_INDISPONIVEL', DUPLICATE_MESSAGE, 'DUPLICADO');
    }

    throw error;
  } finally {
    connection.release();
  }

  return users.byId(idUsuario);
}

async function authenticate(data) {
  const user = await users.byEmail(data.email);

  // Comparacao dummy evita diferencas triviais entre email inexistente e senha errada.
  const dummyHash =
    '$2b$12$C6UzMDM.H6dfI/f/IKcEeOmzSa62HaBGYk9IjqqFYikAc1mc/Oh/a';

  const ok = await verifyPassword(
    data.senha,
    user?.senha_hash || dummyHash
  );

  const invalid = reason =>
    fail(
      401,
      'CREDENCIAIS_INVALIDAS',
      'Credenciais invalidas',
      reason
    );

  if (!user) invalid('USUARIO_NAO_ENCONTRADO');
  if (!ok) invalid('SENHA_INCORRETA');
  if (user.status !== 'ATIVO') invalid('USUARIO_INATIVO');

  if (env.MFA_ENABLED === false) {
    const profile = await users.byId(user.id_usuario);
    if (!profile || profile.status !== 'ATIVO') invalid('USUARIO_INATIVO');
    require('../audit/context').setActor(profile);
    await require('./domain-audit.service').independent({
      event: 'AUTENTICACAO', entityId: user.id_usuario, subjectId: user.id_usuario,
      result: 'SUCESSO', reason: 'OPERACAO_CONCLUIDA'
    });
    return {
      mfaRequired: false, token: require('../utils/security').signToken(user),
      token_type: 'Bearer', expires_in: env.JWT_EXPIRES_IN, user: profile
    };
  }

  return require('./mfa.service').begin(user);
}

async function changePassword(userId, data) {
  const profile = await users.byId(userId);

  if (!profile) {
    fail(404, 'NAO_ENCONTRADO', 'Usuario nao encontrado');
  }

  const user = await users.byEmail(profile.email);

  if (!await verifyPassword(data.atual, user.senha_hash)) {
    fail(401, 'SENHA_ATUAL_INVALIDA', 'Senha atual invalida');
  }

  const changed = await users.changePassword(
    userId,
    await hashPassword(data.nova),
    user.senha_hash
  );

  if (!changed) {
    fail(
      409,
      'SENHA_ALTERADA',
      'Senha alterada em outra sessao; autentique novamente'
    );
  }
}

const {wrap,snapshot,changes}=require('../audit/mutation');
const registerAudited=wrap(register,{event:'USUARIO_CADASTRADO',identify:value=>value.id_usuario});
module.exports = {
  register:registerAudited,
  registerGuide:wrap(registerGuide,{event:'USUARIO_CADASTRADO',identify:value=>value.id_usuario,
    additional:async(value,tx)=>{
      const [rows]=await tx.execute('SELECT id_guia FROM tb_guia WHERE id_usuario=?',[value.id_usuario]);
      const guideId=rows[0].id_guia;
      const after=await snapshot('GUIA_CADASTRADO',guideId,tx);
      await require('./domain-audit.service').record({event:'GUIA_CADASTRADO',entityId:guideId,subjectId:value.id_usuario,
        safeChanges:changes('GUIA',null,after)},tx);
    }}),
  registerStaff:data=>registerAudited(data,data.tipo_usuario,true),
  authenticate: async data => {
    try { return await authenticate(data); }
    catch (error) { await require('./mfa.service').auditFailure(error); throw error; }
  },
  changePassword:wrap(changePassword,userId=>({event:'ALTERACAO_SENHA',beforeId:userId,subjectId:userId}))
};
