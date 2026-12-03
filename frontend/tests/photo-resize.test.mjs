import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsResize, targetSize, resizedName, MAX_UPLOAD_PIXELS } from '../src/lib/photo-resize.ts';

test('foto que já cabe nos limites segue sem recompressão', () => {
  assert.equal(needsResize(4000, 3000, 1_800_000, 'image/jpeg'), false);
  assert.equal(needsResize(1920, 1080, 800_000, 'image/png'), false);
});
test('câmera de 16 MP, arquivo acima de 5 MiB ou formato fora da lista são reduzidos', () => {
  assert.equal(needsResize(4624, 3472, 3_000_000, 'image/jpeg'), true);
  assert.equal(needsResize(2000, 1500, 6_000_000, 'image/jpeg'), true);
  assert.equal(needsResize(2000, 1500, 1_000, 'image/heic'), true);
});
test('dimensões finais: lado maior até 2560 px, até 12 MP, proporção mantida e sem ampliar', () => {
  for (const [w, h] of [[4624, 3472], [8000, 6000], [3472, 4624], [12000, 1000], [6000, 6000]]) {
    const out = targetSize(w, h);
    assert.ok(Math.max(out.width, out.height) <= 2560);
    assert.ok(out.width * out.height <= MAX_UPLOAD_PIXELS);
    assert.ok(Math.abs(out.width / out.height - w / h) < 0.01 * (w / h) + 0.01);
  }
  assert.deepEqual(targetSize(4624, 3472), { width: 2560, height: 1922 });
  assert.deepEqual(targetSize(800, 600), { width: 800, height: 600 });
});
test('arquivo reduzido vira .jpg mantendo o nome', () => {
  assert.equal(resizedName('IMG_2026.HEIC'), 'IMG_2026.jpg');
  assert.equal(resizedName('quarto.png'), 'quarto.jpg');
  assert.equal(resizedName('.png'), 'foto.jpg');
});
test('arquivo acima de 2 MiB é recomprimido para o envio caber em conexões lentas', () => {
  assert.equal(needsResize(2048, 2048, 4_800_000, 'image/png'), true);
  assert.equal(needsResize(4000, 3000, 3_000_000, 'image/jpeg'), true);
  assert.equal(needsResize(1600, 1200, 2 * 1024 * 1024, 'image/jpeg'), false);
});
