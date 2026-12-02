import { test } from 'node:test';
import assert from 'node:assert/strict';
import { androidApiBase, androidOrigin } from '../config/mobile.ts';
test('Android usa a API remota por HTTPS e mantém a origem nativa explícita', () => {
  assert.equal(androidApiBase(), 'https://44.201.28.10/api/v1');assert.equal(androidOrigin, 'https://localhost');
  assert.equal(androidApiBase('https://api.example.test/api/v1/'), 'https://api.example.test/api/v1');
});
test('build Android rejeita API relativa, HTTP, localhost, credenciais e parâmetros', () => {
  for (const value of ['/api/v1','http://44.201.28.10/api/v1','https://localhost/api/v1','https://127.0.0.1/api/v1',
    'https://user:senha@example.test/api/v1','https://example.test/api/v1?token=x','https://example.test/api/v1#token','https://example.test/outra'])
    assert.throws(() => androidApiBase(value));
});
