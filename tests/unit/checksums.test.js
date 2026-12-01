'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
let folder;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hospedja-checksums-'));
  fs.mkdirSync(path.join(folder, 'scripts'));
  fs.copyFileSync(path.resolve(__dirname, '../../scripts/checksums.js'), path.join(folder, 'scripts/checksums.js'));
  fs.writeFileSync(path.join(folder, 'app.js'), 'original\r\n');
});
afterEach(() => {
  if (path.dirname(path.resolve(folder)) !== path.resolve(os.tmpdir()) || !path.basename(folder).startsWith('hospedja-checksums-')) throw new Error('Diretório temporário fora do escopo');
  fs.rmSync(folder, { recursive: true, force: true });
});
const run = (...args) => spawnSync(process.execPath, [path.join(folder, 'scripts/checksums.js'), ...args], { encoding: 'utf8' });
test('manifesto detecta arquivo novo e conteúdo modificado', () => {
  expect(run('--write').status).toBe(0);
  expect(run().status).toBe(0);
  fs.writeFileSync(path.join(folder, 'novo.js'), 'novo');
  expect(run().stderr).toContain('Arquivo sem checksum: novo.js');
  fs.writeFileSync(path.join(folder, 'app.js'), 'alterado');
  expect(run().stderr).toContain('Divergencia: app.js');
});
test('segredos e evidências mutáveis ficam fora; fontes e relatórios são conferidos', () => {
  fs.writeFileSync(path.join(folder, '.env'), 'FAKE_SECRET=local');
  const docs = path.join(folder, 'docs/correcoes-2026-11-30');
  fs.mkdirSync(path.join(docs, 'evidencias'), { recursive: true });
  fs.writeFileSync(path.join(docs, 'RELATORIO.md'), 'relatório');
  fs.writeFileSync(path.join(docs, 'evidencias/run.json'), '{}');
  expect(run('--write').status).toBe(0);
  const manifest = fs.readFileSync(path.join(folder, 'SHA256SUMS.txt'), 'utf8');
  expect(manifest).toContain('RELATORIO.md');
  expect(manifest).not.toContain('.env');
  expect(manifest).not.toContain('run.json');
});
