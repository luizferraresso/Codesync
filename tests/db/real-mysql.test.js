jest.mock('../../src/services/mfa-mail.service',()=>({sendCode:jest.fn().mockResolvedValue(undefined)}));
const mfaMail=require('../../src/services/mfa-mail.service');
/** Integração REAL: exija MySQL 8 com schema isolado, sem seed de produção. */
const request = require('supertest');
const pool = require('../../src/config/database');
const app = require('../../src/app');
const run = process.env.RUN_DB_TESTS === '1';
(run ? describe : describe.skip)('Integração real MySQL',()=>{
  afterAll(async()=> { await pool.end(); });
  test('health faz SELECT 1 no MySQL',async()=>{
    const r=await request(app).get('/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({status:'ok'});
  });
  test('cadastro, login, persistencia bcrypt e auditoria',async()=>{
    const nonce=`tdd-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const email=`${nonce}@example.test`;
    const senha='TesteIntegracao#2026';
    let id;
    try {
      const reg=await request(app).post('/api/v1/auth/register').send({nome:'Teste Integracao',email,senha,cpf:'39053344705'});
      expect(reg.status).toBe(201);
      id=reg.body.data.id_usuario;
      const [stored]=await pool.execute('SELECT senha_hash FROM tb_usuario WHERE id_usuario=?',[id]);
      expect(stored[0].senha_hash).toMatch(/^\$2[aby]\$/);
      expect(stored[0].senha_hash).not.toBe(senha);
      const login=await request(app).post('/api/v1/auth/login').send({email,senha});
      expect(login.status).toBe(200);
      expect(login.body.data.mfaRequired).toBe(true);
      expect(login.body.data.token).toBeUndefined();
      const code=mfaMail.sendCode.mock.calls.at(-1)[1];
      const verified=await request(app).post('/api/v1/auth/verify-2fa').send({challenge:login.body.data.challenge,code});
      expect(verified.status).toBe(200);
      expect(verified.body.data.token).toBeTruthy();
      expect((await request(app).post('/api/v1/auth/verify-2fa').send({challenge:login.body.data.challenge,code})).status).toBe(401);
      // A resposta só chega depois do commit da auditoria setorial.
      const [logs]=await pool.execute(`SELECT evento FROM tb_log_usuario WHERE entidade_id_original=? AND evento='USUARIO_CADASTRADO'
        UNION ALL SELECT evento FROM tb_log_seguranca WHERE actor_id_original=? AND evento='AUTENTICACAO'`,[id,id]);
      expect(logs.map(x=>x.evento)).toEqual(expect.arrayContaining(['USUARIO_CADASTRADO','AUTENTICACAO']));
    } finally {
      if(id) await pool.execute('DELETE FROM tb_usuario WHERE id_usuario=?',[id]);
    }
  });
});
