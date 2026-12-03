import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { auditDomains, auditEvents, auditDate, canReadAudit, availableDomains, actorLabel, eventLabel, safeEntityPath, auditValue, auditChangeValue, auditFieldLabel } from '../src/lib/audit.ts';

test('tela cobre todos os domínios e eventos do catálogo versionado', () => {
  const catalog = JSON.parse(fs.readFileSync(new URL('../../docs/auditoria/catalogo-eventos.v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(auditDomains).sort(), Object.keys(catalog.domains).sort());
  assert.deepEqual(auditEvents.map(([event]) => event).sort(), catalog.events.map(event => event.event).sort());
  assert.equal(new Set(auditEvents.map(([event]) => event)).size, auditEvents.length);
});
test('formata São Paulo e UTC sem alterar o timestamp original', () => {
  const original = '2026-12-01T12:00:00.123456Z';
  assert.match(auditDate(original, false), /09:00:00/); assert.match(auditDate(original, true), /12:00:00/);
  assert.equal(auditDate(null, false), 'Data não informada'); assert.equal(auditDate('invalido', false), 'Data não informada');
});
test('perfil e links permitidos seguem os acessos e telas existentes', () => {
  assert.equal(canReadAudit('ADMIN'), true); assert.equal(canReadAudit('GESTOR_HOSPEDAGEM'), true); assert.equal(canReadAudit('CLIENTE'), false);
  assert.deepEqual(availableDomains('GESTOR_HOSPEDAGEM'), ['HOTEL', 'GESTOR', 'QUARTO']);
  assert.equal(safeEntityPath('/app/hotel/1/room/2'), '/app/hotel/1/room/2'); assert.equal(safeEntityPath('https://example.test'), null);
  assert.equal(safeEntityPath('/app/hotel/1?token=x'), null); assert.equal(safeEntityPath('javascript:alert(1)'), null);
});

test('status de reserva usam rotulo e ID e link interno autorizado',()=>{
  assert.equal(auditFieldLabel('id_status_reserva'),'Situação da reserva');
  assert.equal(auditChangeValue('id_status_reserva','2',{'2':'CONFIRMADA'}),'Confirmada (#2)');
  assert.equal(safeEntityPath('/app/reservations/3'),'/app/reservations/3');
  assert.equal(safeEntityPath('/app/reservations/3?token=privado'),null);
});
test('apresenta ausência de informação e não serializa objetos arbitrários', () => {
  assert.equal(actorLabel({ id: null, profile: null }), 'Não identificado'); assert.equal(eventLabel('LEGADO_PENDENTE'), 'Evento histórico sem classificação');
  assert.equal(auditValue({ senha: 'nao-exibir' }), 'Conteúdo omitido'); assert.equal(auditValue(null), 'Não informado');
});
