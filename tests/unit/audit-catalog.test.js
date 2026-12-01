'use strict';
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../../docs/auditoria/catalogo-eventos.v1.json');
const inventory = require('../../scripts/audit-inventory');

test('L0 cobre todas as rotas mutantes registradas atualmente, sem rota inventada', () => {
  const routers = [
    ['/api/v1/auth', require('../../src/routes/auth.routes')],
    ['/api/v1/admin', require('../../src/routes/admin.routes')],
    ['/api/v1/usuarios', require('../../src/routes/users.routes')],
    ['/api/v1/reservas', require('../../src/routes/reservation.routes')],
    ['/api/v1/pagamentos', require('../../src/routes/payment.routes')],
    ['/api/v1/ocorrencias', require('../../src/routes/occurrence.routes')]
  ];
  const factory = require('../../src/routes/catalog.routes');
  for (const name of ['hoteis','quartos','guias']) routers.push(['/api/v1/' + name, factory(name)]);
  const actual = [];
  for (const [prefix, router] of routers) for (const layer of router.stack) {
    if (!layer.route) continue;
    for (const method of Object.keys(layer.route.methods)) if (['post','put','patch','delete'].includes(method))
      actual.push(method.toUpperCase() + ' ' + prefix + (layer.route.path === '/' ? '' : layer.route.path));
  }
  const documented = catalog.routes.map(r => r.method + ' ' + r.url);
  expect(documented.sort()).toEqual(actual.sort());
  expect(new Set(documented).size).toBe(documented.length);
});

test('L0 distingue os oito destinos existentes e as cinco tabelas ainda a criar', () => {
  const schema = fs.readFileSync(path.resolve(__dirname, '../../docs/auditoria/schema-L0.sql'), 'utf8');
  expect(Object.keys(catalog.domains)).toHaveLength(13);
  for (const d of Object.values(catalog.domains)) {
    expect(schema.includes('CREATE TABLE IF NOT EXISTS ' + d.table + ' (')).toBe(d.existsInCurrentSchema);
  }
  expect(Object.values(catalog.domains).filter(d => d.existsInCurrentSchema)).toHaveLength(8);
  expect(catalog.legacySafety.neverDrop).toBe(true);
  expect(catalog.legacySafety.neverReconstructFromCurrentEntity).toBe(true);
});

test('L0 cada evento e rota tem destino e política explícitos; campos sensíveis nunca são valores autorizados', () => {
  const names = catalog.events.map(e => e.event);
  expect(new Set(names).size).toBe(names.length);
  for (const e of catalog.events) {
    expect(e.table).toBe(catalog.domains[e.domain].table);
    expect(catalog.retentionPolicies[e.retention].automaticPurge).toBe(false);
    expect(e.reasonPolicy).toBe('SERVER_CONTROLLED_REASON_ONLY');
    expect(['BUSINESS_AND_AUDIT_SAME_TRANSACTION','INDEPENDENT_DURABLE_SECURITY_TRANSACTION']).toContain(e.transaction);
    expect(['ADMIN_ONLY','ADMIN_OR_OWN_HOTEL_MANAGER']).toContain(e.readPolicy);
    if(e.phase === 'CURRENT') expect(fs.existsSync(path.resolve(__dirname, '../..', e.producer.split('#')[0]))).toBe(true);
  }
  for (const r of catalog.routes) {
    for (const name of [...r.successEvents,r.failureEvent]) expect(names).toContain(name);
    expect(r.entityIdRule).toBeTruthy();
  }
  for (const d of Object.values(catalog.domains)) for (const field of d.valueFields)
    expect(catalog.fieldsPolicy.forbidden).not.toContain(field);
});

function connection(grant, triggers = []) {
  return { query: jest.fn(async sql => {
    if(sql.startsWith('SELECT DATABASE')) return [[{name:'hospedja',version:'8.4',checked_at_utc:'2026-12-01 03:08:00'}]];
    if(sql === 'SHOW GRANTS') return [[{'Grants':grant}]];
    if(sql.includes('information_schema.TRIGGERS')) return [triggers];
    if(sql.includes('MAX(id_log)')) return [[{max_id:'0',total:0}]];
    return [[]];
  }) };
}
test('L0 resultado vazio com conta DML não é prova de ausência de triggers', async () => {
  const db = connection('GRANT SELECT, INSERT, UPDATE, DELETE ON `hospedja`.* TO app');
  const result = await inventory(db);
  expect(result.triggerInspection).toMatchObject({authoritative:false,conclusion:'INSUFFICIENT_METADATA_PRIVILEGE'});
  for (const [sql] of db.query.mock.calls) expect(sql).toMatch(/^(SELECT|SHOW) /);
});
test.each(['GRANT ALL PRIVILEGES ON *.* TO admin','GRANT TRIGGER ON `hospedja`.* TO auditor'])(
  'L0 confirma triggers somente com privilégio adequado: %s', async grant => {
    expect((await inventory(connection(grant))).triggerInspection).toMatchObject({authoritative:true,conclusion:'NO_TRIGGERS'});
  });
test.each(['GRANT TRIGGER ON `outro`.* TO auditor','GRANT TRIGGER ON `hospedja`.`tb_hotel` TO auditor'])(
  'L0 privilégio de outro schema ou tabela isolada não confirma inventário completo: %s', async grant => {
    expect((await inventory(connection(grant))).triggerInspection.authoritative).toBe(false);
  });
test('L0 preserva os metadados quando há uma trigger visível', async () => {
  const trigger={name:'audit_hotel',table_name:'tb_hotel',operation:'UPDATE',timing:'AFTER'};
  expect((await inventory(connection('GRANT ALL PRIVILEGES ON *.* TO admin',[trigger]))).triggerInspection)
    .toMatchObject({authoritative:true,conclusion:'TRIGGERS_PRESENT',triggers:[trigger]});
});
