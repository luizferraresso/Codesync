// Fixture de negócio: atomicidade real coberta por docs/auditoria/test-l2.cjs.
jest.mock('../../src/audit/mutation',()=>({wrap:fn=>fn}));
jest.mock('../../src/repositories/user.repository');
const users = require('../../src/repositories/user.repository');
const auth = require('../../src/services/auth.service');
const { verifyPassword, verifyToken, hashPassword } = require('../../src/utils/security');

describe('TDD 2/3: cadastro, login e JWT', () => {
  beforeEach(() => jest.resetAllMocks());
  test('cadastra CLIENTE com senha hasheada e retorna perfil publico', async () => {
    users.byEmail.mockResolvedValue(null);
    users.create.mockResolvedValue('10');
    users.byId.mockResolvedValue({id_usuario:'10',nome:'Teste',email:'teste@example.com',tipo_usuario:'CLIENTE',status:'ATIVO'});
    const data = {nome:'Teste',email:'teste@example.com',cpf:'529.982.247-25',senha:'Teste#Segura2026'};
    const result = await auth.register(data);
    const written = users.create.mock.calls[0][0];
    expect(written.tipo_usuario).toBe('CLIENTE');
    expect(written.cpf).toBe('52998224725');
    expect(written).not.toHaveProperty('senha');
    expect(await verifyPassword(data.senha,written.senha_hash)).toBe(true);
    expect(result).not.toHaveProperty('senha_hash');
  });
  test('nega email duplicado (409)', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'7'});
    await expect(auth.register({email:'existente@example.com',senha:'Senha2026#',nome:'Pessoa'}))
      .rejects.toMatchObject({status:409,code:'CADASTRO_INDISPONIVEL',auditCode:'EMAIL_CADASTRADO'});
    expect(users.create).not.toHaveBeenCalled();
  });
  test('nega CPF duplicado mesmo com outro email', async () => {
    users.byCpf.mockResolvedValue({id_usuario:'7'});
    await expect(auth.register({nome:'Pessoa',email:'outro@example.com',cpf:'52998224725',senha:'Senha2026#'}))
      .rejects.toMatchObject({status:409,code:'CADASTRO_INDISPONIVEL',auditCode:'CPF_CADASTRADO'});
    expect(users.create).not.toHaveBeenCalled();
  });
  test('resposta pública não revela se o e-mail ou o CPF já existe', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'7'});
    const byEmail = await auth.register({email:'existente@example.com',senha:'Senha2026#',nome:'Pessoa'}).catch(e => e);
    users.byEmail.mockResolvedValue(null); users.byCpf.mockResolvedValue({id_usuario:'7'});
    const byCpf = await auth.register({nome:'Pessoa',email:'outro@example.com',cpf:'52998224725',senha:'Senha2026#'}).catch(e => e);
    expect([byEmail.code, byEmail.message]).toEqual([byCpf.code, byCpf.message]);
    expect(byEmail.message).not.toMatch(/email|cpf/i);
  });
  test('ADMIN que cadastra equipe recebe o motivo exato', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'7'});
    await expect(auth.registerStaff({nome:'Pessoa',email:'existente@example.com',cpf:'52998224725',senha:'Senha2026#',tipo_usuario:'GUIA'}))
      .rejects.toMatchObject({status:409,code:'EMAIL_CADASTRADO'});
    users.byEmail.mockResolvedValue(null); users.byCpf.mockResolvedValue({id_usuario:'7'});
    await expect(auth.registerStaff({nome:'Pessoa',email:'outro@example.com',cpf:'52998224725',senha:'Senha2026#',tipo_usuario:'GUIA'}))
      .rejects.toMatchObject({status:409,code:'CPF_CADASTRADO'});
  });
  test('login com senha correta entrega JWT sem hash', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'10',senha_hash:await hashPassword('SenhaCerta#2026'),status:'ATIVO'});
    users.byId.mockResolvedValue({id_usuario:'10',tipo_usuario:'CLIENTE',status:'ATIVO'});
    const out = await auth.authenticate({email:'teste@example.com',senha:'SenhaCerta#2026'});
    expect(verifyToken(out.token).sub).toBe('10');
    expect(out.token_type).toBe('Bearer');
    expect(out.user).not.toHaveProperty('senha_hash');
  });
  test('login errado retorna 401 generico', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'10',senha_hash:await hashPassword('SenhaCerta#2026'),status:'ATIVO'});
    await expect(auth.authenticate({email:'teste@example.com',senha:'errada'}))
      .rejects.toMatchObject({status:401,code:'CREDENCIAIS_INVALIDAS'});
  });
  test('nao autentica usuario inativo', async () => {
    users.byEmail.mockResolvedValue({id_usuario:'10',senha_hash:await hashPassword('SenhaCerta#2026'),status:'BLOQUEADO'});
    await expect(auth.authenticate({email:'teste@example.com',senha:'SenhaCerta#2026'}))
      .rejects.toMatchObject({status:401});
  });
  test('troca a senha com verificacao da anterior', async () => {
    users.byId.mockResolvedValue({id_usuario:'10',email:'teste@example.com'});
    users.byEmail.mockResolvedValue({senha_hash:await hashPassword('Anterior#2026')});
    users.changePassword.mockResolvedValue(1);
    await auth.changePassword('10',{atual:'Anterior#2026',nova:'Nova#Segura2026'});
    expect(await verifyPassword('Nova#Segura2026',users.changePassword.mock.calls[0][1])).toBe(true);
  });
});
