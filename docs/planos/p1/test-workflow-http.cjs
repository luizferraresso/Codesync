'use strict';
// Fluxo completo P4/P5/P6 pelas rotas HTTP reais, com MySQL 8.4 isolado (compose.professional-tests.yaml).
// Nunca executa contra host remoto; o e-mail não é usado aqui.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
if (process.env.NODE_ENV !== 'test' || process.env.DB_HOST !== 'db' || !['hospedja_prof_tests', 'prod_like'].includes(process.env.DB_USER))
  throw Error('Execute exclusivamente no compose.professional-tests.yaml');
const pool = require('../../../src/config/database');
const app = require('../../../src/app');
const security = require('../../../src/utils/security');
const sharp = require('sharp');

const results = [];
let current = 'preparacao', server, base;
async function test(name, fn) { current = name; await fn(); results.push({ name, status: 'PASS' }); console.log('PASS ' + name); }
function cpf() {
  const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (let length = 9; length <= 10; length++) {
    const sum = digits.reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    const check = (sum * 10) % 11; digits.push(check === 10 ? 0 : check);
  }
  return digits.join('');
}
const nonce = Date.now() + '-' + randomUUID().slice(0, 6);
const password = 'FluxoCompleto#2026';
async function user(role) {
  const email = `${role.toLowerCase()}-${nonce}-${randomUUID().slice(0, 4)}@example.test`;
  const [row] = await pool.execute('INSERT INTO tb_usuario(nome,email,cpf,senha_hash,tipo_usuario,status) VALUES (?,?,?,?,?,?)',
    ['Fluxo ' + role, email, cpf(), await security.hashPassword(password), role, 'ATIVO']);
  return { id: String(row.insertId), email };
}
async function call(method, path, { token, body, key, form } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (key) headers['Idempotency-Key'] = key;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const response = await fetch(base + path, { method, headers, body: payload });
  const json = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, data: json?.data, error: json?.error };
}
async function login(email) {
  const res = await call('POST', '/api/v1/auth/login', { body: { email, senha: password } });
  assert.equal(res.status, 200, 'login: ' + JSON.stringify(res.error)); return res.data.token;
}
let image;
async function photo(path, token, version) {
  const form = new FormData();
  form.append('arquivo', new Blob([image], { type: 'image/jpeg' }), 'foto.jpg');
  form.append('versao_esperada', String(version));
  form.append('legenda', 'Foto de teste');
  return call('POST', path, { token, form });
}
const hotelBody = {
  nome: 'Pousada Fluxo ' + nonce, descricao: 'Pousada para validação do fluxo completo.', categoria: 'POUSADA',
  checkin_inicio: '14:00', checkout_fim: '12:00', comodidades: ['Wi-Fi', 'Café da manhã']
};
const address = { rua: 'Rua das Flores', numero: '100', cidade: 'São Paulo', estado: 'SP', cep: '01001000', pais: 'BR' };
const roomBody = { nome: 'Casal Standard', tipo: 'CASAL', descricao: 'Quarto com cama de casal.', capacidade: 2, valor_diaria: 250, quantidade_disponivel: 3 };

(async () => {
  image = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#7c3aed' } }).jpeg().toBuffer();
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  const admin = await user('ADMIN'), client = await user('CLIENTE'), other = await user('CLIENTE'), otherManager = await user('GESTOR_HOSPEDAGEM');
  const adminToken = await login(admin.email), otherToken = await login(other.email), otherManagerToken = await login(otherManager.email);
  let clientToken = await login(client.email);
  let applicationId, hotelId, roomId;

  await test('cliente cria solicitação em rascunho fora do catálogo público', async () => {
    const res = await call('POST', '/api/v1/solicitacoes-hospedagem', { token: clientToken, body: { hotel: hotelBody, endereco: address } });
    assert.equal(res.status, 201, JSON.stringify(res.error));
    applicationId = res.data.id; hotelId = res.data.hotel.id_hotel;
    assert.equal(res.data.estado, 'RASCUNHO');
    const pub = await call('GET', '/api/v1/hoteis');
    assert.ok(!pub.data.some(item => String(item.id_hotel) === hotelId));
    assert.equal((await call('GET', '/api/v1/hoteis/' + hotelId)).status, 404);
  });

  await test('outro cliente não enxerga a solicitação (404) e anônimo recebe 401', async () => {
    assert.equal((await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: otherToken })).status, 404);
    assert.equal((await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId)).status, 401);
    const list = await call('GET', '/api/v1/solicitacoes-hospedagem', { token: otherToken });
    assert.equal(list.status, 200); assert.equal(list.data.items.length, 0);
  });

  await test('envio incompleto é recusado com motivo claro', async () => {
    const app1 = await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: clientToken });
    const res = await call('POST', `/api/v1/solicitacoes-hospedagem/${applicationId}/enviar`, { token: clientToken, key: randomUUID(), body: { versao_esperada: app1.data.versao } });
    assert.equal(res.status, 422); assert.ok(['FOTO_OBRIGATORIA', 'QUARTO_OBRIGATORIO'].includes(res.error.code));
  });

  await test('cliente cadastra quarto e fotos da hospedagem e do quarto', async () => {
    const room = await call('POST', `/api/v1/solicitacoes-hospedagem/${applicationId}/quartos`, { token: clientToken, body: { quarto: roomBody } });
    assert.equal(room.status, 201, JSON.stringify(room.error)); roomId = room.data.id_tipo_quarto;
    let app1 = await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: clientToken });
    const hotelPhoto = await photo(`/api/v1/solicitacoes-hospedagem/${applicationId}/fotos`, clientToken, app1.data.hotel.versao);
    assert.equal(hotelPhoto.status, 201, JSON.stringify(hotelPhoto.error));
    app1 = await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: clientToken });
    const roomVersion = app1.data.quartos.find(item => item.id_tipo_quarto === roomId).versao;
    const roomPhoto = await photo(`/api/v1/solicitacoes-hospedagem/${applicationId}/quartos/${roomId}/fotos`, clientToken, roomVersion);
    assert.equal(roomPhoto.status, 201, JSON.stringify(roomPhoto.error));
    const anonymous = await call('GET', `/api/v1/hoteis/${hotelId}/fotos`);
    assert.equal(anonymous.status, 404, 'foto de rascunho não pode ser pública');
  });

  let submitted;
  await test('envio com Idempotency-Key e replay devolvem o mesmo resultado', async () => {
    const app1 = await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: clientToken });
    const key = randomUUID(), body = { versao_esperada: app1.data.versao };
    submitted = await call('POST', `/api/v1/solicitacoes-hospedagem/${applicationId}/enviar`, { token: clientToken, key, body });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.error)); assert.equal(submitted.data.estado, 'ENVIADA');
    const replay = await call('POST', `/api/v1/solicitacoes-hospedagem/${applicationId}/enviar`, { token: clientToken, key, body });
    assert.equal(replay.status, 200); assert.equal(replay.data.versao, submitted.data.versao);
    const edit = await call('PATCH', '/api/v1/solicitacoes-hospedagem/' + applicationId,
      { token: clientToken, body: { versao_esperada: app1.data.versao, hotel: { descricao: 'Formulário antigo' } } });
    assert.equal(edit.status, 409, 'formulário com versão antiga deve receber 409');
  });

  await test('fila do ADMIN: filtros, acesso negado a outros perfis e detalhe', async () => {
    const queue = await call('GET', '/api/v1/admin/cadastros?tipo=HOTEL&estado=ENVIADA&limit=20&offset=0', { token: adminToken });
    assert.equal(queue.status, 200); assert.ok(queue.data.items.some(item => item.id === hotelId));
    const all = await call('GET', '/api/v1/admin/cadastros?tipo=&estado=&limit=50&offset=0', { token: adminToken });
    assert.equal(all.status, 200); assert.ok(all.data.items.some(item => item.id === hotelId));
    assert.equal((await call('GET', '/api/v1/admin/cadastros', { token: clientToken })).status, 403);
    const detail = await call('GET', '/api/v1/admin/cadastros/HOTEL/' + hotelId, { token: adminToken });
    assert.equal(detail.status, 200); assert.equal(detail.data.quartos.length, 1);
    assert.equal(detail.data.solicitante.id_usuario, client.id);
  });

  await test('reprovação exige motivo; titular corrige e reenvia', async () => {
    let detail = await call('GET', '/api/v1/admin/cadastros/HOTEL/' + hotelId, { token: adminToken });
    const noReason = await call('POST', `/api/v1/admin/cadastros/HOTEL/${hotelId}/decisao`,
      { token: adminToken, key: randomUUID(), body: { versao_esperada: detail.data.hotel.versao, decisao: 'REPROVADA' } });
    assert.equal(noReason.status, 422);
    const rejected = await call('POST', `/api/v1/admin/cadastros/HOTEL/${hotelId}/decisao`,
      { token: adminToken, key: randomUUID(), body: { versao_esperada: detail.data.hotel.versao, decisao: 'REPROVADA', motivo: 'Descreva melhor as comodidades.' } });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.error)); assert.equal(rejected.data.hotel.estado, 'REPROVADA');
    const view = await call('GET', '/api/v1/solicitacoes-hospedagem/' + applicationId, { token: clientToken });
    assert.equal(view.data.motivo, 'Descreva melhor as comodidades.');
    const fixed = await call('PATCH', '/api/v1/solicitacoes-hospedagem/' + applicationId,
      { token: clientToken, body: { versao_esperada: view.data.versao, hotel: { comodidades: ['Wi-Fi', 'Café da manhã', 'Piscina'] } } });
    assert.equal(fixed.status, 200, JSON.stringify(fixed.error)); assert.equal(fixed.data.estado, 'RASCUNHO');
    const resend = await call('POST', `/api/v1/solicitacoes-hospedagem/${applicationId}/enviar`,
      { token: clientToken, key: randomUUID(), body: { versao_esperada: fixed.data.versao } });
    assert.equal(resend.status, 200, JSON.stringify(resend.error)); assert.equal(resend.data.estado, 'ENVIADA');
  });

  await test('aprovação publica hotel, quarto e fotos e torna o cliente gestor', async () => {
    const detail = await call('GET', '/api/v1/admin/cadastros/HOTEL/' + hotelId, { token: adminToken });
    const approved = await call('POST', `/api/v1/admin/cadastros/HOTEL/${hotelId}/decisao`,
      { token: adminToken, key: randomUUID(), body: { versao_esperada: detail.data.hotel.versao, decisao: 'APROVADA' } });
    assert.equal(approved.status, 200, JSON.stringify(approved.error)); assert.equal(approved.data.hotel.estado, 'APROVADA');
    assert.ok((await call('GET', '/api/v1/hoteis')).data.some(item => String(item.id_hotel) === hotelId));
    assert.equal((await call('GET', '/api/v1/hoteis/' + hotelId)).status, 200);
    assert.ok((await call('GET', '/api/v1/quartos')).data.some(item => String(item.id_tipo_quarto) === roomId));
    const photos = await call('GET', `/api/v1/hoteis/${hotelId}/fotos`);
    assert.equal(photos.status, 200); assert.equal(photos.data.items.length, 1);
    const file = await fetch(base + photos.data.items[0].url_leitura);
    assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'image/webp');
  });

  await test('perfil alterado revoga o JWT anterior e o novo login acessa a área do gestor', async () => {
    const old = await call('GET', '/api/v1/usuarios/me', { token: clientToken });
    assert.equal(old.status, 401); assert.equal(old.error.code, 'SESSAO_REVOGADA');
    clientToken = await login(client.email);
    const me = await call('GET', '/api/v1/usuarios/me', { token: clientToken });
    assert.equal(me.data.tipo_usuario, 'GESTOR_HOSPEDAGEM');
    const mine = await call('GET', '/api/v1/minhas-hospedagens', { token: clientToken });
    assert.equal(mine.status, 200); assert.ok(mine.data.items.some(item => item.id_hotel === hotelId));
    assert.equal((await call('GET', '/api/v1/minhas-hospedagens/' + hotelId, { token: otherManagerToken })).status, 404);
  });

  await test('diária muda na hora; alteração editorial retira do catálogo até nova aprovação', async () => {
    const rooms = await call('GET', `/api/v1/minhas-hospedagens/${hotelId}/quartos`, { token: clientToken });
    const room = rooms.data.items[0];
    const price = await call('PATCH', `/api/v1/minhas-hospedagens/${hotelId}/quartos/${roomId}`,
      { token: clientToken, body: { versao_esperada: room.versao, quarto: { valor_diaria: 300 } } });
    assert.equal(price.status, 200, JSON.stringify(price.error)); assert.equal(price.data.estado, 'APROVADA');
    assert.ok((await call('GET', '/api/v1/hoteis')).data.some(item => String(item.id_hotel) === hotelId));
    const hotel = await call('GET', '/api/v1/minhas-hospedagens/' + hotelId, { token: clientToken });
    const editorial = await call('PATCH', `/api/v1/minhas-hospedagens/${hotelId}/dados`,
      { token: clientToken, body: { versao_esperada: hotel.data.versao, hotel: { descricao: 'Nova descrição para revisão.' } } });
    assert.equal(editorial.status, 200, JSON.stringify(editorial.error)); assert.equal(editorial.data.estado, 'RASCUNHO');
    assert.ok(!(await call('GET', '/api/v1/hoteis')).data.some(item => String(item.id_hotel) === hotelId));
    const resend = await call('POST', `/api/v1/minhas-hospedagens/${hotelId}/enviar`,
      { token: clientToken, key: randomUUID(), body: { versao_esperada: editorial.data.versao } });
    assert.equal(resend.status, 200, JSON.stringify(resend.error)); assert.equal(resend.data.estado, 'ENVIADA');
    const detail = await call('GET', '/api/v1/admin/cadastros/HOTEL/' + hotelId, { token: adminToken });
    const approved = await call('POST', `/api/v1/admin/cadastros/HOTEL/${hotelId}/decisao`,
      { token: adminToken, key: randomUUID(), body: { versao_esperada: detail.data.hotel.versao, decisao: 'APROVADA' } });
    assert.equal(approved.status, 200, JSON.stringify(approved.error));
    assert.ok((await call('GET', '/api/v1/hoteis')).data.some(item => String(item.id_hotel) === hotelId));
  });

  let guideId, guideToken;
  await test('guia se cadastra, completa a ficha com foto e envia', async () => {
    const email = `guia-${nonce}@example.test`;
    const reg = await call('POST', '/api/v1/auth/register/guide', { body: { nome: 'Guia Fluxo', email, cpf: cpf(), senha: password,
      descricao: 'Passeios pelo centro histórico.', especialidade: 'História', area_atuacao: 'São Paulo', servicos_oferecidos: 'Roteiros a pé' } });
    assert.equal(reg.status, 201, JSON.stringify(reg.error));
    guideToken = await login(email);
    const me = await call('GET', '/api/v1/guias/me', { token: guideToken });
    assert.equal(me.status, 200); guideId = me.data.id_guia;
    assert.ok(!(await call('GET', '/api/v1/guias')).data.some(item => String(item.id_guia) === guideId));
    const patched = await call('PATCH', '/api/v1/guias/me', { token: guideToken, body: { versao_esperada: me.data.versao, alteracoes: { valor_diaria: 180 } } });
    assert.equal(patched.status, 200, JSON.stringify(patched.error));
    const upload = await photo('/api/v1/guias/me/fotos', guideToken, patched.data.versao);
    assert.equal(upload.status, 201, JSON.stringify(upload.error));
    const after = await call('GET', '/api/v1/guias/me', { token: guideToken });
    const sent = await call('POST', '/api/v1/guias/me/enviar', { token: guideToken, key: randomUUID(), body: { versao_esperada: after.data.versao } });
    assert.equal(sent.status, 200, JSON.stringify(sent.error)); assert.equal(sent.data.estado, 'ENVIADA');
    assert.equal((await call('PATCH', '/api/v1/guias/me', { token: clientToken, body: { versao_esperada: 1, alteracoes: { nome: 'X' } } })).status, 403);
  });

  await test('ADMIN corrige a ficha do guia, aprova e o guia aparece no catálogo', async () => {
    let detail = await call('GET', '/api/v1/admin/cadastros/GUIA/' + guideId, { token: adminToken });
    assert.equal(detail.status, 200);
    const fix = await call('PATCH', '/api/v1/admin/cadastros/GUIA/' + guideId,
      { token: adminToken, body: { versao_esperada: detail.data.guia.versao, alteracoes: { area_atuacao: 'São Paulo e região' } } });
    assert.equal(fix.status, 200, JSON.stringify(fix.error));
    // Correção editorial devolve a rascunho; o titular reenvia e o ADMIN decide.
    const me = await call('GET', '/api/v1/guias/me', { token: guideToken });
    const resend = await call('POST', '/api/v1/guias/me/enviar', { token: guideToken, key: randomUUID(), body: { versao_esperada: me.data.versao } });
    assert.equal(resend.status, 200, JSON.stringify(resend.error));
    detail = await call('GET', '/api/v1/admin/cadastros/GUIA/' + guideId, { token: adminToken });
    const approved = await call('POST', `/api/v1/admin/cadastros/GUIA/${guideId}/decisao`,
      { token: adminToken, key: randomUUID(), body: { versao_esperada: detail.data.guia.versao, decisao: 'APROVADA' } });
    assert.equal(approved.status, 200, JSON.stringify(approved.error));
    assert.ok((await call('GET', '/api/v1/guias')).data.some(item => String(item.id_guia) === guideId));
    assert.equal((await call('GET', `/api/v1/guias/${guideId}/fotos`)).data.items.length, 1);
  });

  await test('decisões e envios ficam na auditoria por domínio, sem dados pessoais', async () => {
    const [hotelEvents] = await pool.execute("SELECT evento,resultado,diff,motivo FROM tb_log_hotel WHERE id_hotel=? AND resultado='SUCESSO'", [hotelId]);
    const names = new Set(hotelEvents.map(row => row.evento));
    for (const event of ['HOTEL_SOLICITACAO_CRIADA', 'HOTEL_CADASTRO_ENVIADO', 'HOTEL_REPROVACAO', 'HOTEL_APROVACAO', 'HOTEL_FOTO_ADICIONADA'])
      assert.ok(names.has(event), 'evento ausente: ' + event);
    const [guideEvents] = await pool.execute("SELECT evento FROM tb_log_guia WHERE id_guia=? AND resultado='SUCESSO'", [guideId]);
    assert.ok(guideEvents.some(row => row.evento === 'GUIA_APROVACAO'));
    const serialized = JSON.stringify(hotelEvents);
    assert.ok(!serialized.includes(client.email) && !serialized.includes(password));
  });

  console.log('WORKFLOW_RESULT=' + JSON.stringify({ success: true, suite: 'workflow-http-mysql84', passed: results.length, productionContacted: false, results }));
})().catch(error => {
  console.error('FAIL ' + current + ' (' + (error.code || error.message) + ')');
  console.log('WORKFLOW_RESULT=' + JSON.stringify({ success: false, failed: current, passed: results.length }));
  process.exitCode = 1;
}).finally(async () => { if (server) server.close(); await pool.end(); });
