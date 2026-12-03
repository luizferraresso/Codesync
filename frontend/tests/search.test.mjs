import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingQuery, guestsLabel, normalize, parseSearch, periodLabel, placeLabel, searchError, searchToParams, resolveDestination,destinationTerm,cityParams } from '../src/lib/search.ts';
const now = Date.parse('2026-12-03T23:30:00Z');
const valid = { cidade: 'Uberlândia', uf: 'MG', bairro: 'Centro', checkin: '2026-12-04', checkout: '2026-12-07', hospedes: 3 };
test('texto ambíguo não escolhe primeira sugestão; UF digitada resolve o município correto',()=>{
  const a={tipo:'CIDADE',cidade:'São João',uf:'MG',bairro:null,rotulo:'São João, MG'},b={...a,uf:'SP',rotulo:'São João, SP'};
  assert.equal(resolveDestination('São João',[a,b]),null);assert.equal(resolveDestination('sao joao, sp',[a,b]),b);
  assert.deepEqual(destinationTerm(' São João - SP '),{term:'São João',uf:'SP'});assert.equal(resolveDestination('São João',[]),null);
  assert.equal(resolveDestination('sao jo',[a]),a);
});
test('troca de cidade remove o bairro e preserva apenas datas/hóspedes',()=>{
  assert.equal(cityParams(valid).toString(),'checkin=2026-12-04&checkout=2026-12-07&hospedes=3');
});
test('normaliza acentos, caixa e espaços', () => assert.equal(normalize('  UBERLÂNDIA  MG '), 'uberlandia mg'));
test('critérios fazem ida e volta pela URL, sem campos alheios', () => {
  assert.deepEqual(parseSearch(searchToParams(valid)), valid);
  assert.deepEqual(parseSearch(new URLSearchParams('quarto=9')), {});
  assert.deepEqual(parseSearch(new URLSearchParams('cidade=Uberaba&uf=mg')), { cidade: 'Uberaba', uf: 'MG' });
  assert.equal(searchToParams({ cidade: 'Uberlândia', bairro: null }).toString(), 'cidade=Uberl%C3%A2ndia');
  assert.equal(searchError(parseSearch(new URLSearchParams('hospedes=abc')), now), 'Informe de 1 a 50 hóspedes.');
});
test('valida datas reais, UTC, intervalo de 30 noites e horizonte de 365 dias', () => {
  assert.equal(searchError(valid, now), null);
  for (const data of [
    { checkin: '2026-12-03' }, { checkin: '2026-02-30' }, { checkout: '2026-12-04' },
    { checkout: '2027-01-04' }, { checkin: '2027-12-04', checkout: '2027-12-05' },
    { checkout: undefined }, { checkin: '2026-12-4' }, { checkout: 'inválida' },
  ]) assert.ok(searchError({ ...valid, ...data }, now));
  assert.equal(searchError({ checkin: '2027-12-03', checkout: '2027-12-04' }, now), null);
  assert.equal(searchError({ checkin: '2026-12-04', checkout: '2027-01-03' }, now), null);
  assert.equal(searchError({ ...valid, checkin: '2026-12-04' }, Date.parse('2026-12-04T00:01:00Z')), 'O check-in deve ser a partir de amanhã.');
});
test('hóspedes inteiros entre 1 e 50 e destino compatível com o servidor', () => {
  for (const hospedes of [0, 51, 1.5, NaN, Infinity]) assert.ok(searchError({ hospedes }, now));
  for (const hospedes of [1, 50]) assert.equal(searchError({ hospedes }, now), null);
  for (const data of [{ uf: 'MG' }, { bairro: 'Centro' }, { cidade: 'X' }, { cidade: '  ' }, { cidade: 'a/b' }, { cidade: 'a,b' }, { cidade: 'a'.repeat(71) }, { cidade: 'Uberaba', uf: 'M' }]) assert.ok(searchError(data, now));
  assert.equal(searchError({}, now), null);
  assert.equal(searchError({ cidade: "São João d'Água (Centro)", uf: 'MG' }, now), null);
});
test('rótulos e repasse da reserva incluem apenas os campos necessários', () => {
  assert.equal(placeLabel(valid), 'Centro, Uberlândia, MG');
  assert.equal(placeLabel({}), 'Qual cidade ou bairro?');
  assert.equal(periodLabel(valid), '04/12/2026 → 07/12/2026');
  assert.equal(periodLabel({}), 'Escolha as datas');
  assert.equal(guestsLabel(1), '1 hóspede');
  assert.equal(guestsLabel(3), '3 hóspedes');
  assert.equal(bookingQuery(valid), 'checkin=2026-12-04&checkout=2026-12-07&hospedes=3');
});
