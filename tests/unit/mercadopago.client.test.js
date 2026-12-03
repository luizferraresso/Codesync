'use strict';
// fetch simulado: nenhuma requisição real sai para o Mercado Pago.
const TOKEN = 'TEST-0000000000000000-000000-ficticio-somente-teste';
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), PAYMENTS_ENABLED: true, MP_ACCESS_TOKEN: 'TEST-0000000000000000-000000-ficticio-somente-teste', MP_TIMEOUT_MS: 1000 }));
const env = require('../../src/config/env');
const client = require('../../src/integrations/mercadopago.client');
const reply = (status, body) => ({ ok: status < 400, status, json: async () => { if (body instanceof Error) throw body; return body; } });

beforeEach(() => { env.PAYMENTS_ENABLED = true; env.MP_ACCESS_TOKEN = TOKEN; global.fetch = jest.fn(); });
afterAll(() => { delete global.fetch; });

test('cria preferência com token só no cabeçalho e chave de idempotência', async () => {
  fetch.mockResolvedValue(reply(201, { id: 'pref-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1', sandbox_init_point: 'https://evil.example/x' }));
  expect(await client.createPreference({ items: [] }, 'hj-pref-1')).toEqual({ id: 'pref-1', url: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' });
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('https://api.mercadopago.com/checkout/preferences');
  expect(options).toMatchObject({ method: 'POST', redirect: 'error', body: '{"items":[]}' });
  expect(options.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}`, 'X-Idempotency-Key': 'hj-pref-1', 'Content-Type': 'application/json' });
  expect(url).not.toContain(TOKEN);
});
test('usa sandbox_init_point quando init_point falta', async () => {
  fetch.mockResolvedValue(reply(201, { id: 'p', sandbox_init_point: 'https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=p' }));
  expect((await client.createPreference({})).url).toContain('sandbox.mercadopago.com.br');
});
test.each([
  ['host estranho', 'https://mercadopago.com.br.evil.example/x'],
  ['http sem TLS', 'http://www.mercadopago.com.br/x'],
  ['credencial na URL', 'https://user:pass@www.mercadopago.com.br/x'],
  ['URL inválida', 'não é url'],
  ['ausente', undefined]
])('recusa URL de checkout com %s', async (_name, initPoint) => {
  fetch.mockResolvedValue(reply(201, { id: 'p', init_point: initPoint }));
  await expect(client.createPreference({})).rejects.toMatchObject({ status: 502, code: 'PROVEDOR_URL_INVALIDA' });
});
test('resposta sem ID é inválida', async () => {
  fetch.mockResolvedValue(reply(201, { init_point: 'https://www.mercadopago.com.br/x' }));
  await expect(client.createPreference({})).rejects.toMatchObject({ code: 'PROVEDOR_RESPOSTA_INVALIDA' });
});
test.each([
  [Object.assign(new Error('t'), { name: 'TimeoutError' }), 'PROVEDOR_TEMPO_ESGOTADO'],
  [new Error('rede'), 'PROVEDOR_INDISPONIVEL']
])('falha de rede vira 502 sem detalhes (%#)', async (error, code) => {
  fetch.mockRejectedValue(error);
  await expect(client.searchPayments('hj-pag-1')).rejects.toMatchObject({ status: 502, code });
});
test.each([[401, 'PROVEDOR_CREDENCIAL_INVALIDA'], [403, 'PROVEDOR_CREDENCIAL_INVALIDA'], [400, 'PROVEDOR_RECUSOU'], [500, 'PROVEDOR_RECUSOU']])('HTTP %i vira %s', async (status, code) => {
  fetch.mockResolvedValue(reply(status, { message: 'detalhe do provedor' }));
  await expect(client.createPreference({})).rejects.toMatchObject({ status: 502, code });
});
test('corpo que não é JSON é recusado', async () => {
  fetch.mockResolvedValue(reply(200, new SyntaxError('x')));
  await expect(client.searchPayments('hj-pag-1')).rejects.toMatchObject({ code: 'PROVEDOR_RECUSOU' });
});
test('desligado ou sem token: 503 sem chamar a rede', async () => {
  env.PAYMENTS_ENABLED = false;
  await expect(client.searchPayments('x')).rejects.toMatchObject({ status: 503 });
  env.PAYMENTS_ENABLED = true; env.MP_ACCESS_TOKEN = undefined;
  await expect(client.createPreference({})).rejects.toMatchObject({ status: 503 });
  expect(fetch).not.toHaveBeenCalled();
});
test('busca por referência devolve só os campos conferidos, sem dados do pagador', async () => {
  fetch.mockResolvedValue(reply(200, { results: [
    { id: 123, status: 'approved', transaction_amount: 10, currency_id: 'BRL', external_reference: 'hj-pag-1', live_mode: false, collector_id: 55,
      payment_type_id: 'credit_card', payment_method_id: 'visa', date_approved: '2026-12-02T10:00:00Z', payer: { email: 'x@y' }, card: { last_four_digits: '1234' } },
    { status: 5 }, null
  ] }));
  const result = await client.searchPayments('hj-pag-1');
  expect(fetch.mock.calls[0][0]).toBe('https://api.mercadopago.com/v1/payments/search?external_reference=hj-pag-1&sort=date_created&criteria=desc&limit=30');
  expect(result[0]).toEqual({ id: '123', status: 'approved', transaction_amount: 10, currency_id: 'BRL', external_reference: 'hj-pag-1', live_mode: false,
    collector_id: '55', payment_type_id: 'credit_card', payment_method_id: 'visa', date_approved: '2026-12-02T10:00:00Z' });
  expect(result[1]).toMatchObject({ id: null, status: null, collector_id: null, date_approved: null });
  expect(result).toHaveLength(2);
});
test('busca sem lista de resultados é inválida', async () => {
  fetch.mockResolvedValue(reply(200, { paging: {} }));
  await expect(client.searchPayments('hj-pag-1')).rejects.toMatchObject({ code: 'PROVEDOR_RESPOSTA_INVALIDA' });
});

describe('variáveis de ambiente do pagamento', () => {
  const load = vars => {
    const saved = { ...process.env };
    Object.assign(process.env, vars);
    try { let value; jest.isolateModules(() => { value = jest.requireActual('../../src/config/env'); }); return value; }
    finally { process.env = saved; }
  };
  test('desligado por padrão e sem exigir token', () => {
    expect(load({ PAYMENTS_ENABLED: 'false', MP_ACCESS_TOKEN: '', MP_EXPECTED_COLLECTOR_ID: '' })).toMatchObject({ PAYMENTS_ENABLED: false, MP_EXPECTED_LIVE_MODE: false, MP_EXPECTED_COLLECTOR_ID: undefined });
  });
  test('ligado sem token impede a inicialização, sem mostrar valores', () => {
    expect(() => load({ PAYMENTS_ENABLED: 'true', MP_ACCESS_TOKEN: '' })).toThrow('Variaveis de ambiente invalidas: MP_ACCESS_TOKEN');
  });
  test('live_mode=true (conta vendedora de teste) exige o recebedor', () => {
    expect(() => load({ PAYMENTS_ENABLED: 'true', MP_ACCESS_TOKEN: TOKEN, MP_EXPECTED_LIVE_MODE: 'true', MP_EXPECTED_COLLECTOR_ID: '' }))
      .toThrow('Variaveis de ambiente invalidas: MP_EXPECTED_COLLECTOR_ID');
    expect(load({ PAYMENTS_ENABLED: 'true', MP_ACCESS_TOKEN: TOKEN, MP_EXPECTED_LIVE_MODE: 'true', MP_EXPECTED_COLLECTOR_ID: '456' }))
      .toMatchObject({ MP_EXPECTED_LIVE_MODE: true, MP_EXPECTED_COLLECTOR_ID: '456' });
  });
  test('ligado com token válido', () => {
    expect(load({ PAYMENTS_ENABLED: 'true', MP_ACCESS_TOKEN: TOKEN, MP_EXPECTED_COLLECTOR_ID: '123' })).toMatchObject({ PAYMENTS_ENABLED: true, MP_EXPECTED_COLLECTOR_ID: '123' });
  });
});
