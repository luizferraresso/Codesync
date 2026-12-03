import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeCheckoutUrl, newKey, estimate, nightsBetween } from '../src/lib/payment.ts';
test('só aceita a URL HTTPS oficial do checkout do Mercado Pago', () => {
  assert.equal(safeCheckoutUrl('https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1'), 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1');
  assert.ok(safeCheckoutUrl('https://sandbox.mercadopago.com.br/x'));
  for (const bad of ['http://www.mercadopago.com.br/x', 'https://mercadopago.com.br.evil.example/x', 'https://u:p@www.mercadopago.com.br/x', 'javascript:alert(1)', 'não é url', '/relativa'])
    assert.equal(safeCheckoutUrl(bad), null, bad);
});
test('chave de idempotência é UUID v4, inclusive sem randomUUID', () => {
  const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newKey(), v4);
  const original = crypto.randomUUID;
  try {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    const a = newKey(), b = newKey();
    assert.match(a, v4); assert.notEqual(a, b);
  } finally { Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true }); }
});
test('estimativa = diária × noites × quartos, em centavos', () => {
  assert.equal(nightsBetween('2099-01-01', '2099-01-04'), 3);
  assert.deepEqual(estimate('250.50', '2099-01-01', '2099-01-04', 2), { nights: 3, total: 1503 });
  assert.deepEqual(estimate(0.1, '2099-01-01', '2099-01-04', 3), { nights: 3, total: 0.9 });
  assert.equal(estimate('100', '2099-01-04', '2099-01-01', 1), null);
  assert.equal(estimate('abc', '2099-01-01', '2099-01-02', 1), null);
});
