import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCepAddress, cepDigits, fieldList, isCompleteCep, lookupCep, maskCep, parseViaCep } from '../src/lib/cep.ts';

const viaCep = { cep: '01001-000', logradouro: 'Praça da Sé', complemento: 'lado ímpar', unidade: '', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP', estado: 'São Paulo', ibge: '3550308', ddd: '11' };
const json = (body, status = 200) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('CEP aceita digitação e colagem com ou sem hífen e aplica a máscara 00000-000', () => {
  for (const raw of ['01001000', '01001-000', ' 01.001-000 ', 'CEP 01001 000']) assert.equal(cepDigits(raw), '01001000', raw);
  assert.equal(maskCep('01001'), '01001');
  assert.equal(maskCep('010010'), '01001-0');
  assert.equal(maskCep('01001-000'), '01001-000');
  assert.equal(maskCep('0100100099'), '01001-000');
  assert.equal(maskCep('abc'), '');
  assert.equal(isCompleteCep('0100100'), false);
  assert.equal(isCompleteCep('01001000'), true);
});

test('consulta bem-sucedida usa a URL oficial e devolve só rua, bairro, cidade e UF', async () => {
  const calls = [];
  const result = await lookupCep('01001000', { fetchImpl: async (url, init) => { calls.push([url, init.credentials]); return json(viaCep)(); } });
  assert.deepEqual(calls, [['https://viacep.com.br/ws/01001000/json/', 'omit']]);
  assert.deepEqual(result, { status: 'found', address: { cep: '01001000', rua: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', estado: 'SP' } });
});

test('CEP incompleto não consulta; formato recusado (400) é inválido', async () => {
  let called = false;
  assert.deepEqual(await lookupCep('0100100', { fetchImpl: async () => { called = true; return json({})(); } }), { status: 'invalid' });
  assert.equal(called, false);
  assert.deepEqual(await lookupCep('00000000', { fetchImpl: json({}, 400) }), { status: 'invalid' });
});

test('CEP inexistente: erro "true" (atual) e true (antigo)', async () => {
  assert.deepEqual(await lookupCep('99999999', { fetchImpl: json({ erro: 'true' }) }), { status: 'not-found' });
  assert.deepEqual(parseViaCep({ erro: true }, '99999999'), { status: 'not-found' });
});

test('retorno parcial (CEP geral da cidade) deixa rua e bairro em branco para preenchimento manual', () => {
  const result = parseViaCep({ cep: '38180-000', logradouro: '', bairro: '', localidade: 'Araxá', uf: 'MG' }, '38180000');
  assert.deepEqual(result, { status: 'found', address: { cep: '38180000', rua: '', bairro: '', cidade: 'Araxá', estado: 'MG' } });
});

test('resposta inesperada, CEP divergente, UF fora da lista e textos longos são tratados com segurança', () => {
  assert.equal(parseViaCep(null, '01001000').status, 'unavailable');
  assert.equal(parseViaCep([viaCep], '01001000').status, 'unavailable');
  assert.equal(parseViaCep({ ...viaCep, cep: '02002-000' }, '01001000').status, 'unavailable');
  const odd = parseViaCep({ ...viaCep, uf: 'XX', logradouro: 'R'.repeat(300) }, '01001000');
  assert.equal(odd.status, 'found');
  assert.equal(odd.address.estado, '');
  assert.equal(odd.address.rua.length, 150);
});

test('falha de rede, erro HTTP e corpo inválido viram serviço indisponível', async () => {
  assert.deepEqual(await lookupCep('01001000', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), { status: 'unavailable', reason: 'network' });
  assert.deepEqual(await lookupCep('01001000', { fetchImpl: json({}, 503) }), { status: 'unavailable', reason: 'response' });
  assert.deepEqual(await lookupCep('01001000', { fetchImpl: async () => new Response('<html>', { status: 200 }) }), { status: 'unavailable', reason: 'response' });
});

const hanging = async (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));

test('timeout encerra a consulta como indisponível', async () => {
  assert.deepEqual(await lookupCep('01001000', { fetchImpl: hanging, timeoutMs: 20 }), { status: 'unavailable', reason: 'timeout' });
});

test('cancelamento pelo chamador (CEP trocado) rejeita com AbortError para descartar a resposta antiga', async () => {
  const controller = new AbortController();
  const pending = lookupCep('01001000', { fetchImpl: hanging, signal: controller.signal, timeoutMs: 5000 });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(lookupCep('01001000', { fetchImpl: json(viaCep), signal: controller.signal }), { name: 'AbortError' });
});

const address = { cep: '01001000', rua: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', estado: 'SP' };

test('preenche formulário vazio sem tocar em número e complemento', () => {
  const result = applyCepAddress({ cep: '01001-000', rua: '', numero: '', complemento: '', bairro: '', cidade: '', estado: '' }, address, new Set(), '');
  assert.deepEqual(result.values, { cep: '01001-000', rua: 'Praça da Sé', numero: '', complemento: '', bairro: 'Sé', cidade: 'São Paulo', estado: 'SP' });
  assert.deepEqual(result.filled, ['rua', 'bairro', 'cidade', 'estado']);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.reviewNumber, false);
});

test('edição manual feita enquanto a consulta estava pendente é preservada e vira conflito explícito', () => {
  const result = applyCepAddress({ rua: 'Rua digitada', bairro: '', cidade: '', estado: '' }, address, new Set(['rua']), '');
  assert.equal(result.values.rua, 'Rua digitada');
  assert.deepEqual(result.conflicts, [{ field: 'rua', current: 'Rua digitada', found: 'Praça da Sé' }]);
  assert.equal(result.values.cidade, 'São Paulo');
  const same = applyCepAddress({ rua: 'praça da se', bairro: '', cidade: '', estado: '' }, address, new Set(['rua']), '');
  assert.deepEqual(same.conflicts, [], 'mesmo valor sem acento/caixa não é conflito');
});

test('troca de CEP substitui o endereço anterior, limpa o que o serviço não informou e pede conferência do número', () => {
  const previous = { cep: '38180-000', rua: 'Rua Antiga', numero: '120', complemento: 'Sala 2', bairro: 'Centro', cidade: 'Araxá', estado: 'MG' };
  const partial = { cep: '38180000', rua: '', bairro: '', cidade: 'Araxá', estado: 'MG' };
  const result = applyCepAddress(previous, partial, new Set(), '01001000');
  assert.equal(result.values.rua, '');
  assert.equal(result.values.bairro, '');
  assert.deepEqual(result.missing, ['rua', 'bairro']);
  assert.equal(result.values.numero, '120');
  assert.equal(result.values.complemento, 'Sala 2');
  assert.equal(result.reviewNumber, true);
  assert.equal(fieldList(result.missing), 'rua e bairro');
  assert.equal(fieldList(['rua', 'bairro', 'estado']), 'rua, bairro e UF');
});
