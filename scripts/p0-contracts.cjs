'use strict';
// Só documentação/tipos; não registra rotas, não conecta banco e não lê .env.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'docs/planos/p0/contratos.openapi.json');
const target = path.join(root, 'frontend/src/api/contracts/professional-p0.ts');
const spec = JSON.parse(fs.readFileSync(source, 'utf8'));

function type(schema) {
  let result;
  if (schema.$ref) result = 'P0' + schema.$ref.split('/').pop();
  else if (schema.oneOf) result = '(' + schema.oneOf.map(type).join(' | ') + ')';
  else if (schema.enum) result = schema.enum.map(value => JSON.stringify(value)).join(' | ');
  else if (schema.type === 'object') {
    const required = new Set(schema.required || []);
    result = '{\n' + Object.entries(schema.properties || {}).map(([key,value]) =>
      `  ${JSON.stringify(key)}${required.has(key) ? '' : '?'}: ${type(value)};`).join('\n') + '\n}';
  } else if (schema.type === 'array') result = `Array<${type(schema.items)}>`;
  else if (schema.type === 'integer' || schema.type === 'number') result = 'number';
  else if (schema.type === 'boolean') result = 'boolean';
  else if (schema.type === 'string') result = schema.format === 'binary' ? 'Blob' : 'string';
  else throw new Error('Schema fora do subconjunto suportado');
  return schema.nullable ? '(' + result + ' | null)' : result;
}

function validate() {
  assert.equal(spec.openapi, '3.0.3');
  assert.equal(spec['x-implementation-status'], 'PLANNED');
  assert.ok(spec.servers.every(server => new URL(server.url).hostname.endsWith('.invalid')));
  assert.equal(spec['x-policy'].professionalProfileMode, 'SINGLE');
  assert.equal(spec['x-policy'].automaticRoleChange, false);
  const ids = new Set();
  let operations = 0;
  for (const [route, methods] of Object.entries(spec.paths)) {
    for (const operation of Object.values(methods)) {
      operations++;
      assert.ok(operation.operationId && !ids.has(operation.operationId));
      ids.add(operation.operationId);
      assert.equal(operation['x-implementation-status'], 'PLANNED');
      assert.ok(operation['x-access'].scope);
      const roles = operation['x-access'].roles;
      assert.ok(Array.isArray(operation.security));
      if (roles.length) assert.deepEqual(operation.security, [{bearerAuth:[]}]);
      else assert.deepEqual(operation.security, []);
      if (route.startsWith('/api/v1/admin/')) assert.deepEqual(roles, ['ADMIN']);
      for (const [,name] of route.matchAll(/\{([^}]+)\}/g))
        assert.ok(operation.parameters?.some(p => p.in === 'path' && p.name === name && p.required));
    }
  }
  function walk(value) {
    if (!value || typeof value !== 'object') return;
    if (value.$ref) {
      assert.ok(value.$ref.startsWith('#/'));
      let resolved = spec;
      for (const key of value.$ref.slice(2).split('/')) resolved = resolved?.[key];
      assert.ok(resolved, 'Referencia inexistente: '+value.$ref);
    }
    if (value.type === 'object') {
      assert.equal(value.additionalProperties, false);
      for (const key of value.required || []) assert.ok(Object.hasOwn(value.properties, key));
    }
    for (const item of Object.values(value)) walk(item);
  }
  walk(spec);
  return operations;
}

function render() {
  return '// Gerado por node scripts/p0-contracts.cjs --write. Não editar manualmente.\n' +
    '// Contratos futuros P0; não representam endpoints disponíveis. Sem integração com o cliente atual.\n\n' +
    Object.entries(spec.components.schemas).map(([name,schema]) => `export type P0${name} = ${type(schema)};\n`).join('\n');
}

if (require.main === module) {
  const count = validate();
  const output = render();
  if (process.argv.includes('--write')) {
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.writeFileSync(target, output);
  } else assert.equal(fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n'), output, 'Tipos fora de sincronia: execute --write');
  console.log(`P0: ${Object.keys(spec.components.schemas).length} schemas, ${count} operacoes futuras, referencias e tipos conferidos.`);
}
module.exports = {spec, validate, render};
