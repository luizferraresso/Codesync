'use strict';
const preflight = require('../../scripts/preflight-deploy');

function database({ missingGuideReason = false } = {}) {
  const query = jest.fn(async sql => {
    if (sql.includes('IS_NULLABLE')) return [[{ IS_NULLABLE: 'NO' }]];
    if (sql.includes('table_constraints')) return [[{}, {}]];
    return [[{}]];
  });
  const execute = jest.fn(async sql => [
    missingGuideReason && sql.includes("column_name='motivo_reprovacao'") ? [] : [{}]
  ]);
  return { query, execute };
}

test('preflight impede promover a versão nova quando falta a migração 003', async () => {
  const db = database({ missingGuideReason: true });
  await expect(preflight(db, { NODE_ENV: 'test' })).rejects.toThrow('003_motivo_reprovacao_guia');
  expect(db.query.mock.calls.some(([sql]) => sql.includes('tb_status_reserva'))).toBe(false);
});

test('preflight permite banco completo sem executar alterações de schema', async () => {
  const db = database();
  await expect(preflight(db, { NODE_ENV: 'production', DB_SSL_CA_PATH: '/certs/rds.pem' })).resolves.toBeUndefined();
  for (const [sql] of [...db.query.mock.calls, ...db.execute.mock.calls]) expect(sql).toMatch(/^SELECT/);
});

test('preflight exige validação TLS para produção antes de acessar o banco', async () => {
  const db = database();
  await expect(preflight(db, { NODE_ENV: 'production', DB_SSL_CA_PATH: '' })).rejects.toThrow('DB_SSL_CA_PATH');
  expect(db.query).not.toHaveBeenCalled();
});
