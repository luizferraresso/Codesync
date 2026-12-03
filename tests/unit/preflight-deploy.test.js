'use strict';
const preflight = require('../../scripts/preflight-deploy');

const SCHEMA_GRANTS = [{ 'Grants for hospedja_app@%': 'GRANT SELECT, INSERT, UPDATE, DELETE ON `hospedja`.* TO `hospedja_app`@`%`' }];
function database({ missingGuideReason = false, missingDomainAudit = false, missingProfessional = false, missingWorkflow=false, missingMfa = false, missingContext = false, grants = SCHEMA_GRANTS } = {}) {
  const query = jest.fn(async sql => {
    if (sql.startsWith('SHOW GRANTS')) return [grants];
    if (sql.includes('DATABASE() AS')) return [[{ database: 'hospedja' }]];
    if (sql.includes('IS_NULLABLE')) return [[{ IS_NULLABLE: 'NO' }]];
    if (sql.includes('table_constraints')) return [[{}, {}]];
    if (sql.includes('tb_audit_control')) return [[{schema_version:4}]];
    if (sql.includes('tb_professional_control')) return [[{schema_version:5}]];
    return [[{}]];
  });
  const execute = jest.fn(async sql => {
    if(sql.includes('workflow_total'))return [[{workflow_total:missingWorkflow?0:7}]];
    if(sql.includes('mfa_total'))return [[{mfa_total:missingMfa?0:8}]];
    if(sql.includes('context_total'))return [[{context_total:missingContext?0:5}]];
    if(sql.includes('professional_total'))return [[{professional_total:missingProfessional?0:Object.values(require('../../database/migrations/005_professional_areas').requiredColumns).reduce((n,fields)=>n+fields.length,0)}]];
    if(sql.includes('COUNT(*) AS total'))return [[{total:missingDomainAudit?0:84}]];
    return [missingGuideReason && sql.includes("column_name='motivo_reprovacao'") ? [] : [{}]];
  });
  return { query, execute };
}

test('preflight impede promover a versão nova quando falta a migração 003', async () => {
  const db = database({ missingGuideReason: true });
  await expect(preflight(db, { NODE_ENV: 'test' })).rejects.toThrow('003_motivo_reprovacao_guia');
  expect(db.query.mock.calls.some(([sql]) => sql.includes('tb_status_reserva'))).toBe(false);
});
test('preflight impede release sem migracao007 e nao executa DDL',async()=>{
  const db=database({missingWorkflow:true});await expect(preflight(db,{NODE_ENV:'test'})).rejects.toThrow('007_human_decisions_refunds');
  for(const [sql] of [...db.query.mock.calls,...db.execute.mock.calls])expect(sql).toMatch(/^(SELECT|SHOW GRANTS)/);
});

test('preflight permite banco completo sem executar alterações de schema', async () => {
  const db = database();
  await expect(preflight(db, { NODE_ENV: 'production', DB_SSL_CA_PATH: '/certs/rds.pem', MFA_MAIL_PROVIDER:'ses', SES_FROM_EMAIL:'teste@example.test', MFA_ENCRYPTION_KEY:'ab'.repeat(32) })).resolves.toBeUndefined();
  for (const [sql] of [...db.query.mock.calls, ...db.execute.mock.calls]) expect(sql).toMatch(/^(SELECT|SHOW GRANTS)/);
});

test('preflight exige validação TLS para produção antes de acessar o banco', async () => {
  const db = database();
  await expect(preflight(db, { NODE_ENV: 'production', DB_SSL_CA_PATH: '' })).rejects.toThrow('DB_SSL_CA_PATH');
  expect(db.query).not.toHaveBeenCalled();
});

test('preflight bloqueia release de auditoria sem migração 004', async () => {
  await expect(preflight(database({missingDomainAudit:true}),{NODE_ENV:'test'})).rejects.toThrow('004_domain_audit');
});

test('preflight bloqueia release profissional antes de migracao005 sem alterar schema',async()=>{
  const db=database({missingProfessional:true});
  await expect(preflight(db,{NODE_ENV:'test'})).rejects.toThrow('005_professional_areas');
  for(const [sql] of [...db.query.mock.calls,...db.execute.mock.calls])expect(sql).toMatch(/^(SELECT|SHOW GRANTS)/);
});

// Desde a L3 a conta da aplicação tem escrita por tabela (tb_log somente leitura).
const perTable = tables => [
  { g: 'GRANT USAGE ON *.* TO `hospedja_app`@`%`' },
  { g: 'GRANT SELECT ON `hospedja`.* TO `hospedja_app`@`%`' },
  { g: 'GRANT INSERT, UPDATE ON `hospedja`.`tb_usuario_mfa_email` TO `hospedja_app`@`%`' },
  { g: 'GRANT INSERT ON `hospedja`.`tb_reserva_contexto` TO `hospedja_app`@`%`' },
  ...tables.map(table => ({ g: `GRANT INSERT, UPDATE, DELETE ON \`hospedja\`.\`${table}\` TO \`hospedja_app\`@\`%\`` }))
];
const professionalTables = [...require('../../database/migrations/005_professional_areas').writableTables, ...require('../../scripts/preflight-deploy').baseWritableTables];

test('preflight bloqueia promoção se a conta da aplicação não pode gravar as tabelas novas', async () => {
  const db = database({ grants: perTable(['tb_hotel', 'tb_guia']) });
  await expect(preflight(db, { NODE_ENV: 'test' })).rejects.toThrow('GRANT_PENDENTE: conceda INSERT, UPDATE, DELETE em ' + professionalTables.join(', '));
});

test('preflight aceita GRANT por tabela nas tabelas novas e informa só a faltante', async () => {
  await expect(preflight(database({ grants: perTable(professionalTables) }), { NODE_ENV: 'test' })).resolves.toBeUndefined();
  const partial = database({ grants: perTable(professionalTables.filter(t => t !== 'tb_recuperacao_senha')) });
  await expect(preflight(partial, { NODE_ENV: 'test' })).rejects.toThrow(/em tb_recuperacao_senha$/);
  const noFavorites = database({ grants: perTable(professionalTables.filter(t => t !== 'tb_favorito')) });
  await expect(preflight(noFavorites, { NODE_ENV: 'test' })).rejects.toThrow(/em tb_favorito$/);
  // SAC (chatbot): sem GRANT em atendimento e mensagens, o deploy para antes de promover a API.
  const noSac = database({ grants: perTable(professionalTables.filter(t => !['tb_atendimento', 'tb_mensagem'].includes(t))) });
  await expect(preflight(noSac, { NODE_ENV: 'test' })).rejects.toThrow(/em tb_atendimento, tb_mensagem$/);
  // Passeio com guia: sem GRANT em tb_reserva_guia, o deploy para antes de promover a API.
  const noTour = database({ grants: perTable(professionalTables.filter(t => t !== 'tb_reserva_guia')) });
  await expect(preflight(noTour, { NODE_ENV: 'test' })).rejects.toThrow(/em tb_reserva_guia$/);
  // Busca: sem GRANT em tb_pesquisa, o histórico na conta falharia; o deploy para antes.
  const noHistory = database({ grants: perTable(professionalTables.filter(t => t !== 'tb_pesquisa')) });
  await expect(preflight(noHistory, { NODE_ENV: 'test' })).rejects.toThrow(/em tb_pesquisa$/);
});

test('ALL PRIVILEGES no schema (banco local de testes) satisfaz a verificação', async () => {
  const db = database({ grants: [{ g: 'GRANT ALL PRIVILEGES ON `hospedja`.* TO `hospedja_hml`@`%`' }] });
  await expect(preflight(db, { NODE_ENV: 'test' })).resolves.toBeUndefined();
});

test('preflight bloqueia deploy sem segredo ou remetente do MFA', async () => {
  const db=database();
  await expect(preflight(db,{NODE_ENV:'production',DB_SSL_CA_PATH:'/certs/rds.pem'})).rejects.toThrow('MFA_CONFIG_PENDENTE');
  expect(db.query).not.toHaveBeenCalled();
});
test('preflight bloqueia deploy sem migration 007', async () => {
  await expect(preflight(database({missingMfa:true}),{NODE_ENV:'test'})).rejects.toThrow('008_email_mfa');
});
test('preflight exige SELECT, INSERT e UPDATE na tabela MFA sem exigir DELETE', async () => {
  const grants=perTable(professionalTables);
  await expect(preflight(database({grants}),{NODE_ENV:'test'})).resolves.toBeUndefined();
  await expect(preflight(database({grants:grants.filter(row=>!String(row.g).includes('tb_usuario_mfa_email'))}),{NODE_ENV:'test'})).rejects.toThrow('GRANT_PENDENTE: conceda SELECT, INSERT, UPDATE em tb_usuario_mfa_email');
});

test('preflight exige migracao009 e somente SELECT/INSERT no contexto imutavel',async()=>{
  await expect(preflight(database({missingContext:true}),{NODE_ENV:'test'})).rejects.toThrow('009_reservation_context');
  const grants=perTable(professionalTables);
  await expect(preflight(database({grants}),{NODE_ENV:'test'})).resolves.toBeUndefined();
  await expect(preflight(database({grants:grants.filter(row=>!String(row.g).includes('tb_reserva_contexto'))}),{NODE_ENV:'test'})).rejects.toThrow('SELECT, INSERT em tb_reserva_contexto');
});
