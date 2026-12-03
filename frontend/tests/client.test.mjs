import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, ApiError } from '../src/api/client.ts';

test('multipart preserva FormData e deixa o navegador definir o boundary', async()=>{
  const original=globalThis.fetch;
  try {
    const body=new FormData();body.append('arquivo',new Blob(['imagem'],{type:'image/png'}),'foto.png');
    globalThis.fetch=async(_url,init)=>{assert.equal(init.body,body);assert.equal(init.headers.has('Content-Type'),false);assert.equal(init.headers.get('Authorization'),'Bearer teste');return Response.json({data:{id:'1'}});};
    const request=createClient({baseUrl:'/api/v1',getToken:()=> 'teste',onUnauthorized(){}});
    assert.deepEqual(await request('/guias/me/fotos',{method:'POST',body}),{id:'1'});
  }finally{globalThis.fetch=original;}
});

test('envia JSON e Bearer, extrai data e não utiliza cookies', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'https://example.test/api/v1/usuarios/me');
      assert.equal(init.headers.get('Authorization'), 'Bearer token-ficticio');
      assert.equal(init.headers.get('Content-Type'), 'application/json');
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      return Response.json({ data: { nome: 'Teste' } });
    };
    const request = createClient({ baseUrl: 'https://example.test/api/v1/', getToken: () => 'token-ficticio', onUnauthorized() {} });
    assert.deepEqual(await request('/usuarios/me', { method: 'PATCH', body: '{"nome":"Teste"}' }), { nome: 'Teste' });
  } finally { globalThis.fetch = original; }
});
test('preserva código e mensagem de conflito sem invalidar sessão', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: { code: 'CPF_CADASTRADO', message: 'CPF já cadastrado' } }, { status: 409 });
    const request = createClient({ baseUrl: '/api/v1', getToken: () => 'ficticio', onUnauthorized() { assert.fail('não deve sair'); } });
    await assert.rejects(request('/auth/register'), e => e instanceof ApiError && e.status === 409 && e.code === 'CPF_CADASTRADO');
  } finally { globalThis.fetch = original; }
});
test('sessão expirada invalida o token utilizado, senha atual errada mantém sessão', async () => {
  const original = globalThis.fetch;
  let invalidations = 0;
  try {
    const request = createClient({ baseUrl: '/api/v1', getToken: () => 'antigo', onUnauthorized(token) { assert.equal(token, 'antigo'); invalidations++; } });
    globalThis.fetch = async () => Response.json({ error: { code: 'TOKEN_INVALIDO', message: 'Token expirado' } }, { status: 401 });
    await assert.rejects(request('/usuarios/me'));
    assert.equal(invalidations, 1);
    globalThis.fetch = async () => Response.json({ error: { code: 'SENHA_ATUAL_INVALIDA', message: 'Senha atual inválida' } }, { status: 401 });
    await assert.rejects(request('/auth/password'));
    assert.equal(invalidations, 1);
  } finally { globalThis.fetch = original; }
});
test('operações 204 não exigem JSON; falhas de rede e HTML não são sucesso', async () => {
  const original = globalThis.fetch;
  try {
    const request = createClient({ baseUrl: '/api/v1', getToken: () => null, onUnauthorized() {} });
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await request('/auth/password'), undefined);
    globalThis.fetch = async () => { throw new TypeError('network'); };
    await assert.rejects(request('/hoteis'), e => e.code === 'CONEXAO_INDISPONIVEL');
    globalThis.fetch = async () => new Response('<html>proxy</html>', { status: 200 });
    await assert.rejects(request('/hoteis'), e => e.code === 'RESPOSTA_INVALIDA');
  } finally { globalThis.fetch = original; }
});

test('envio lento estoura o prazo com mensagem própria, não como falta de conexão', async () => {
  const original = globalThis.fetch;
  // No Node 22 o timer do AbortSignal.timeout não segura o processo: mantém o event loop vivo até o aborto.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    const request = createClient({ baseUrl: '/api/v1', getToken: () => null, onUnauthorized() {} });
    await assert.rejects(request('/minhas-hospedagens/1/fotos', { method: 'POST', body: new FormData(), timeoutMs: 20 }),
      e => e instanceof ApiError && e.code === 'TEMPO_ESGOTADO' && /demorou/.test(e.message));
  } finally { clearInterval(keepAlive); globalThis.fetch = original; }
});
test('envio de foto usa prazo maior que o padrão de 15 s', async () => {
  const original = globalThis.fetch;
  try {
    let timeout;
    globalThis.fetch = (_url, init) => new Promise((resolve, reject) => {
      const started = Date.now();
      init.signal.addEventListener('abort', () => { timeout = Date.now() - started; reject(init.signal.reason); });
      setTimeout(() => resolve(Response.json({ data: { ok: true } })), 60);
    });
    const request = createClient({ baseUrl: '/api/v1', getToken: () => null, onUnauthorized() {} });
    assert.deepEqual(await request('/x', { method: 'POST', body: new FormData(), timeoutMs: 5000 }), { ok: true });
    assert.equal(timeout, undefined);
  } finally { globalThis.fetch = original; }
});
test('413 do proxy em HTML vira mensagem de foto grande', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html>413 Request Entity Too Large</html>', { status: 413, headers: { 'Content-Type': 'text/html' } });
    const request = createClient({ baseUrl: '/api/v1', getToken: () => null, onUnauthorized() {} });
    await assert.rejects(request('/minhas-hospedagens/1/fotos', { method: 'POST', body: new FormData() }),
      e => e instanceof ApiError && e.status === 413 && e.code === 'FOTO_MUITO_GRANDE' && /5 MiB/.test(e.message));
  } finally { globalThis.fetch = original; }
});
