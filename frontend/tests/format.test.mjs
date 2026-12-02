import { test } from 'node:test';
import assert from 'node:assert/strict';
import { area, lowestRate, placeOf, plural, reservationState, roomFacts } from '../src/lib/format.ts';

test('textos naturais de quartos: plural, área e fatos na ordem de comparação', () => {
  assert.equal(plural(1, 'cama', 'camas'), '1 cama');
  assert.equal(plural('2', 'cama', 'camas'), '2 camas');
  assert.equal(plural(1500, 'hóspede', 'hóspedes'), '1.500 hóspedes');
  assert.equal(area('55.00'), '55 m²');
  assert.equal(area(18.5), '18,5 m²');
  for (const empty of [null, undefined, '', 0, 'abc']) assert.equal(area(empty), '', String(empty));
  assert.deepEqual(roomFacts({ capacidade: 2, quantidade_camas: 1, tamanho_m2: '55.00' }), ['Até 2 hóspedes', '1 cama', '55 m²']);
  assert.deepEqual(roomFacts({ capacidade: 1, quantidade_camas: null, tamanho_m2: null }), ['Até 1 hóspede']);
});

test('localização só aparece com cidade e UF; bairro é opcional', () => {
  assert.equal(placeOf({ bairro: 'Centro', cidade: 'Uberaba', uf: 'MG' }), 'Centro · Uberaba – MG');
  assert.equal(placeOf({ bairro: null, cidade: 'Araxá', uf: 'MG' }), 'Araxá – MG');
  for (const missing of [null, undefined, { cidade: 'Araxá', uf: '' }, { bairro: 'Centro', cidade: '', uf: 'MG' }]) assert.equal(placeOf(missing), '');
});

test('menor diária considera só os quartos da hospedagem', () => {
  const rooms = [{ id_hotel: '7', valor_diaria: '220.00' }, { id_hotel: 7, valor_diaria: '180.50' }, { id_hotel: '8', valor_diaria: '90.00' }];
  assert.equal(lowestRate(rooms, '7'), 180.5);
  assert.equal(lowestRate(rooms, '9'), null);
});

test('situações de reserva diferenciam rascunho, pendente, confirmada e cancelada', () => {
  assert.equal(reservationState('PENDENTE', '0.00').label, 'Rascunho');
  assert.equal(reservationState('PENDENTE', null).tone, 'draft');
  assert.equal(reservationState('PENDENTE', '440.00').label, 'Aguardando pagamento');
  assert.equal(reservationState('CONFIRMADA', '440.00').tone, 'confirmed');
  assert.equal(reservationState('CANCELADA', '0').label, 'Cancelada');
  assert.equal(reservationState('EM_ANALISE', '0').label, 'Em analise');
});
