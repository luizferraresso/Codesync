// Fixture de negócio: atomicidade real coberta por docs/auditoria/test-l2.cjs.
jest.mock('../../src/audit/mutation',()=>({wrap:fn=>fn}));
const request = require('supertest');
// Isolar o contador por teste, mantendo o middleware e o limite reais.
jest.mock('express-rate-limit', () => {
  const real = jest.requireActual('express-rate-limit');
  const limiters = [];
  const factory = options => { const limiter = real(options); limiters.push(limiter); return limiter; };
  factory.resetTestCounters = () => limiters.forEach(limiter => limiter.resetKey('127.0.0.1'));
  return factory;
});
jest.mock('../../src/repositories/user.repository');
jest.mock('../../src/services/domain-audit.service', () => ({independent:jest.fn(async()=>{}),record:jest.fn(async()=>{})}));
jest.mock('../../src/services/mfa-mail.service',()=>({sendCode:jest.fn(async()=>{})}));
jest.mock('../../src/config/database',()=>({execute:jest.fn(),query:jest.fn()}));
jest.mock('../../src/audit/transaction',()=>({run:jest.fn()}));
const pool = require('../../src/config/database');
const transaction = require('../../src/audit/transaction');
const mail = require('../../src/services/mfa-mail.service');
const users = require('../../src/repositories/user.repository');
const audit = require('../../src/services/domain-audit.service');
const {verifyToken,signToken} = require('../../src/utils/security');
const app = require('../../src/app');
const env = require('../../src/config/env');
const db = new Map();
let nextId = 100;
const challenges = new Map();
const tx = {execute:jest.fn(async(sql,values)=>{
  const id=String(values[values.length-1]);
  if(sql.startsWith('SELECT id_usuario,email,status,token_version')) return [[...db.values()].filter(u=>u.id_usuario===id)];
  if(sql.startsWith('SELECT * FROM tb_usuario_mfa_email')) return [[challenges.get(id)].filter(Boolean)];
  if(sql.startsWith('INSERT INTO tb_usuario_mfa_email')) {
    challenges.set(id,{attempts:0,attempt_until:0,last_sent:0});return [{affectedRows:1}];
  }
  const row=challenges.get(id);
  if(sql.includes('SET challenge_hash=')) {
    [row.challenge_hash,row.code_mac,row.challenge_expires,row.challenge_version,row.last_sent]=values;
    return [{affectedRows:1}];
  }
  if(sql.includes('SET attempts=?,attempt_until=?')) {
    [row.attempts,row.attempt_until]=values;return [{affectedRows:1}];
  }
  if(sql.includes('SET attempts=0')) {
    Object.assign(row,{attempts:0,attempt_until:0,challenge_hash:null,code_mac:null,challenge_expires:null,challenge_version:null});
    return [{affectedRows:1}];
  }
  throw new Error('SQL MFA inesperado: '+sql);
})};

beforeEach(() => {
  require('express-rate-limit').resetTestCounters();
  jest.clearAllMocks(); db.clear(); challenges.clear(); nextId=100;
  mail.sendCode.mockResolvedValue(undefined);
  transaction.run.mockImplementation(fn=>fn(tx));
  pool.execute.mockImplementation(async(sql,values)=>{
    if(sql.startsWith('SELECT id_usuario FROM tb_usuario_mfa_email')) {
      return [[...challenges].filter(([,row])=>row.challenge_hash?.equals(values[0])).map(([id_usuario])=>({id_usuario}))];
    }
    if(sql.startsWith('UPDATE tb_usuario_mfa_email SET challenge_hash=NULL')) {
      const row=challenges.get(String(values[0]));
      if(row?.challenge_hash?.equals(values[1])) Object.assign(row,{challenge_hash:null,code_mac:null,challenge_expires:null,challenge_version:null});
      return [{affectedRows:1}];
    }
    throw new Error('SQL MFA inesperado: '+sql);
  });
  users.byEmail.mockImplementation(async email => db.get(email)||null);
  users.byCpf.mockImplementation(async cpf => [...db.values()].find(user => user.cpf === cpf) || null);
  users.byId.mockImplementation(async (id,includeTokenVersion=false) => {
    const u=[...db.values()].find(x=>String(x.id_usuario)===String(id));
    if (!u) return null;
    const {senha_hash,token_version,...safe}=u;
    return includeTokenVersion?{...safe,token_version}:safe;
  });
  users.create.mockImplementation(async data => {
    const id=String(++nextId);
    db.set(data.email,{...data,id_usuario:id,status:'ATIVO',token_version:0});
    return id;
  });
});
const payload={nome:'Aluno Exemplo',email:'aluno.tdd@example.com',cpf:'529.982.247-25',senha:'Aluno#Senha2026'};
async function register() {return request(app).post('/api/v1/auth/register').send(payload);}
const startLogin=()=>request(app).post('/api/v1/auth/login').send({email:payload.email,senha:payload.senha});
const verifyLogin=(challenge,code)=>request(app).post('/api/v1/auth/verify-2fa').send({challenge,code});
async function completeLogin(){
  const r=await startLogin();
  expect(r.status).toBe(200);
  return verifyLogin(r.body.data.challenge,mail.sendCode.mock.calls[0][1]);
}

describe('Login local com MFA desativado', () => {
  beforeEach(() => { env.MFA_ENABLED = false; });
  afterEach(() => { env.MFA_ENABLED = true; });

  test('senha correta abre sessao sem enviar codigo e registra auditoria', async () => {
    await register();
    const response = await startLogin();
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ mfaRequired: false, token_type: 'Bearer', user: { email: payload.email } });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data).not.toHaveProperty('challenge');
    expect(JSON.stringify(response.body)).not.toMatch(/senha_hash|Aluno#Senha2026/);
    expect(mail.sendCode).not.toHaveBeenCalled();
    expect(challenges.size).toBe(0);
    expect(verifyToken(response.body.data.token)).toMatchObject({ sub: '101', mfa: false });
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({ event: 'AUTENTICACAO', result: 'SUCESSO' }));
    const header = `Bearer ${response.body.data.token}`;
    expect((await request(app).get('/api/v1/usuarios/me').set('Authorization', header)).status).toBe(200);
    expect((await request(app).get('/api/v1/usuarios').set('Authorization', header)).status).toBe(403);
    env.MFA_ENABLED = true;
    expect((await request(app).get('/api/v1/usuarios/me').set('Authorization', header)).status).toBe(401);
  });

  test('mantem validacao de senha e bloqueio de conta inativa', async () => {
    await register();
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: payload.email, senha: 'errada' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.data?.token).toBeUndefined();
    db.get(payload.email).status = 'BLOQUEADO';
    expect((await startLogin()).status).toBe(401);
    expect(mail.sendCode).not.toHaveBeenCalled();
  });

  test('senha alterada revoga tambem a sessao local', async () => {
    await register();
    const response = await startLogin();
    db.get(payload.email).token_version++;
    const me = await request(app).get('/api/v1/usuarios/me').set('Authorization', `Bearer ${response.body.data.token}`);
    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe('SESSAO_REVOGADA');
  });

  test('falha na auditoria impede emissao da sessao local', async () => {
    await register();
    audit.independent.mockRejectedValueOnce(new Error('Auditoria indisponivel'));
    const response = await startLogin();
    expect(response.status).toBe(500);
    expect(response.body.data?.token).toBeUndefined();
  });
});

describe('API HTTP (Supertest, repositorio simulado)',()=>{
  test('POST register => 201, sem senha ou hash na resposta',async()=>{
    const r=await register();
    expect(r.status).toBe(201);
    expect(r.body.data.email).toBe(payload.email);
    expect(JSON.stringify(r.body)).not.toMatch(/senha|senha_hash|Aluno#Senha2026/);
  });
  test('POST register invalido => 422',async()=>{
    const r=await request(app).post('/api/v1/auth/register').send({nome:'X',email:'incorreto',senha:'curta'});
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('DADOS_INVALIDOS');
  });
  test('cadastro duplicado => 409',async()=>{
    expect((await register()).status).toBe(201);
    expect((await register()).status).toBe(409);
  });
  test.each([undefined,null,'','11111111111','52998224724','abc52998224725'])('cadastro recusa CPF invalido: %s',async cpf=>{
    const r=await request(app).post('/api/v1/auth/register').send({...payload,cpf});
    expect(r.status).toBe(422);
    expect(users.create).not.toHaveBeenCalled();
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({reason:'CPF_INVALIDO'}));
  });
  test('CPF com e sem mascara nao permite segundo cadastro',async()=>{
    expect((await register()).status).toBe(201);
    const r=await request(app).post('/api/v1/auth/register').send({...payload,email:'outro@example.test',cpf:'52998224725'});
    expect(r.status).toBe(409);
    // Resposta genérica: não revela se o CPF ou o e-mail já existe; o motivo exato fica na auditoria.
    expect(r.body.error.code).toBe('CADASTRO_INDISPONIVEL');
    expect(r.body.error.message).not.toMatch(/cpf|email/i);
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({reason:'CPF_CADASTRADO'}));
  });
  test('login exige código por email antes do JWT; desafio é de uso único',async()=>{
    await register();
    expect((await request(app).get('/api/v1/usuarios/me')).status).toBe(401);
    const r=await startLogin();
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.data).toMatchObject({mfaRequired:true,expiresIn:300});
    expect(r.body.data.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.body.data).not.toHaveProperty('token');
    expect(r.body.data).not.toHaveProperty('code');
    expect(mail.sendCode).toHaveBeenCalledTimes(1);
    const [to,code]=mail.sendCode.mock.calls[0];
    expect(to).toBe(payload.email);
    expect(code).toMatch(/^\d{6}$/);
    expect(audit.record).not.toHaveBeenCalled();
    const wrong=await verifyLogin(r.body.data.challenge,code==='000000'?'000001':'000000');
    expect(wrong.status).toBe(401);
    expect(wrong.body.data?.token).toBeUndefined();
    const verified=await verifyLogin(r.body.data.challenge,code);
    expect(verified.status).toBe(200);
    expect(verified.headers['cache-control']).toBe('no-store');
    expect(verifyToken(verified.body.data.token)).toMatchObject({sub:'101',mfa:'email'});
    const me=await request(app).get('/api/v1/usuarios/me').set('Authorization',`Bearer ${verified.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(payload.email);
    expect((await verifyLogin(r.body.data.challenge,code)).status).toBe(401);
  });
  test('JWT sem segundo fator não autoriza uma rota protegida',async()=>{
    await register();
    const token=signToken({id_usuario:'101',token_version:0});
    expect((await request(app).get('/api/v1/usuarios/me').set('Authorization',`Bearer ${token}`)).status).toBe(401);
  });
  test('falha no envio do código impede login',async()=>{
    await register();
    mail.sendCode.mockRejectedValueOnce(new Error('Falha simulada de envio'));
    const r=await startLogin();
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('MFA_ENVIO_FALHOU');
    expect(r.body.data?.token).toBeUndefined();
    expect(challenges.get('101').challenge_hash).toBeNull();
  });
  test('login incorreto => 401',async()=>{
    await register();
    const r=await request(app).post('/api/v1/auth/login').send({email:payload.email,senha:'errada'});
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('CREDENCIAIS_INVALIDAS');
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({reason:'SENHA_INCORRETA'}));
  });
  test('login inexistente mantem resposta generica e registra causa especifica',async()=>{
    const r=await request(app).post('/api/v1/auth/login').send({email:'inexistente@example.test',senha:'Senha#2026'});
    expect(r.status).toBe(401);
    expect(r.body.error.message).toBe('Credenciais invalidas');
    expect(audit.independent).toHaveBeenCalledWith(expect.objectContaining({reason:'USUARIO_NAO_ENCONTRADO'}));
  });
  test('token alterado => 401 e perfil cliente nao administra usuarios',async()=>{
    await register();
    const r=await completeLogin();
    expect(r.status).toBe(200);
    const jwt=r.body.data.token;
    expect((await request(app).get('/api/v1/usuarios/me').set('Authorization',`Bearer ${jwt.split('.').slice(0,2).join('.')}.INVALIDA`)).status).toBe(401);
    expect((await request(app).get('/api/v1/usuarios').set('Authorization',`Bearer ${jwt}`)).status).toBe(403);
  });
  test('middleware nao duplica auditoria de sucessos dos servicos',async()=>{
    await register();
    const r=await completeLogin();
    expect(r.status).toBe(200);
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({event:'AUTENTICACAO',result:'SUCESSO'}),tx);
    await new Promise(resolve=>setImmediate(resolve));
    const events=audit.independent.mock.calls.map(x=>x[0]);
    expect(events).toEqual([]); // Sem duplicação de sucesso HTTP; contrato real validado na suíte L2 MySQL.
    expect(JSON.stringify(events)).not.toContain(payload.senha);
  });
  test('rota nao encontrada => 404 padronizado',async()=>{
    const r=await request(app).get('/api/v1/inexistente');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('ROTA_NAO_ENCONTRADA');
  });
});
