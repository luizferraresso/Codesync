'use strict';
// Banco temporário separado dentro do MySQL da demonstração; não modifica o banco hospedja.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const req = createRequire(path.join(root, 'package.json'));
const mysql = req('mysql2/promise');
const database = 'hospedja_migracao_' + Date.now();
const results = [];
async function check(name, fn) {
  try { results.push({ name, status: 'PASS', details: await fn() }); }
  catch (e) { results.push({ name, status: 'FAIL', error: e.message }); }
  console.log(JSON.stringify(results.at(-1)));
}
function script(file) {
  const r = spawnSync(process.execPath, [file], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test', DB_HOST: '127.0.0.1', DB_PORT: '3309', DB_NAME: database, DB_USER: 'root', DB_PASSWORD: 'RevisaoLocalRoot#2026', JWT_SECRET: 'segredo_ficticio_migracao_local_minimo_32_caracteres', DB_SSL_CA_PATH: '', LOG_FILE: '' } });
  return { code: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
}
let connection;
(async () => {
  connection = await mysql.createConnection({ host: '127.0.0.1', port: 3309, user: 'root', password: 'RevisaoLocalRoot#2026', multipleStatements: true });
  const old = spawnSync('git', ['-c', 'safe.directory=' + root.split(path.sep).join('/'), 'show', '1a66bb2:database/01_schema.sql'], { cwd: root, encoding: 'utf8' });
  if (old.status !== 0) throw new Error('Não foi possível ler o schema anterior pelo Git');
  const renameDatabase = text => text.replace(/CREATE DATABASE IF NOT EXISTS hospedja\b/g, `CREATE DATABASE IF NOT EXISTS ${database}`).replace(/USE hospedja;/g, `USE ${database};`);
  await connection.query(renameDatabase(old.stdout));
  await connection.query(renameDatabase(fs.readFileSync(path.join(root, 'aws/02_status_basicos.sql'), 'utf8')));
  await check('Schema anterior não possui motivo_reprovacao', async () => {
    const [rows] = await connection.query(`SHOW COLUMNS FROM ${database}.tb_guia LIKE 'motivo_reprovacao'`);
    if (rows.length) throw new Error('Coluna já existe no cenário legado');
    return { database, columnAbsent: true };
  });
  await check('Preflight deve bloquear versão nova quando migração 003 está ausente', async () => {
    const r = script('scripts/preflight-deploy.js');
    if (r.code === 0) throw new Error('Preflight aprovou banco sem motivo_reprovacao: ' + r.stdout);
    if (!/003|motivo_reprovacao/.test(r.stderr)) throw new Error('Falhou por outro motivo: ' + JSON.stringify(r));
    return r;
  });
  await check('Migração real do schema anterior aplica 003', async () => {
    const r = script('scripts/migrate.js'); if (r.code !== 0) throw new Error(JSON.stringify(r));
    const [rows] = await connection.query(`SHOW COLUMNS FROM ${database}.tb_guia LIKE 'motivo_reprovacao'`); if (rows.length !== 1) throw new Error('Coluna não criada');
    return r;
  });
  await check('Repetir migração é seguro e preflight passa após migrar', async () => {
    const migration = script('scripts/migrate.js'); const preflight = script('scripts/preflight-deploy.js');
    if (migration.code !== 0 || preflight.code !== 0) throw new Error(JSON.stringify({ migration, preflight }));
    return { migration, preflight };
  });
})().catch(e => { results.push({ name: 'Preparação', status: 'FAIL', error: e.message }); })
  .finally(async () => {
    if (connection) await connection.end();
    fs.writeFileSync(path.join(__dirname, 'evidencias/migration-real.json'), JSON.stringify({ checkedAt: new Date().toISOString(), database, results }, null, 2));
    if (results.some(r => r.status === 'FAIL')) process.exitCode = 1;
  });
