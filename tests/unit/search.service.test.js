'use strict';
const search = require('../../src/services/search.service');

test('normaliza acentos, maiúsculas e espaços', () => {
  expect(search.normalize('  UBERLÂNDIA ')).toBe('uberlandia');
  expect(search.normalize('São  João')).toBe('sao joao');
  expect(search.normalize(null)).toBe('');
});
test('lugar: cidade sem acento, UF e bairro opcionais', () => {
  const loc = { cidade: 'Uberlândia', uf: 'MG', bairro: 'Santa Mônica' };
  expect(search.matchesPlace(loc, {})).toBe(true);
  expect(search.matchesPlace(loc, { cidade: 'uberlandia' })).toBe(true);
  expect(search.matchesPlace(loc, { cidade: 'Uberlândia', uf: 'SP' })).toBe(false);
  expect(search.matchesPlace(loc, { cidade: 'Uberlândia', bairro: 'santa monica' })).toBe(true);
  expect(search.matchesPlace(null, { cidade: 'Uberlândia' })).toBe(false);
});
test('oferta ignora quarto sem capacidade, sem diária válida, sem vaga e grupos acima de 10 quartos', () => {
  const busy = new Map([['3', 2]]);
  const rooms = [
    { id_tipo_quarto: '1', capacidade: 0, valor_diaria: '10.00', quantidade_disponivel: 5 },
    { id_tipo_quarto: '2', capacidade: 2, valor_diaria: 'abc', quantidade_disponivel: 5 },
    { id_tipo_quarto: '3', capacidade: 2, valor_diaria: '50.00', quantidade_disponivel: 2 },
    { id_tipo_quarto: '4', capacidade: 2, valor_diaria: '0.00', quantidade_disponivel: 5 },
    { id_tipo_quarto: '5', capacidade: 2, valor_diaria: '80.00', quantidade_disponivel: 5, nome: 'Duplo' }
  ];
  expect(search.bestOffer(rooms, busy, 3, 2)).toMatchObject({ id_tipo_quarto: '5', quartos: 2, total: '320.00' });
  expect(search.bestOffer(rooms, busy, 21, 2)).toBeNull();
  expect(search.isSearch({ limit: 10 })).toBe(false);
  expect(search.isSearch({ hospedes: 1 })).toBe(true);
});
