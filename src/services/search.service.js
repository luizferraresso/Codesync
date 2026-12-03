'use strict';
// Busca de hospedagens (Onde, Quando, Quem) e sugestões de destino.
// Tudo parte do catálogo público (hotéis e quartos publicados, DTOs sem dados internos).
const catalog = require('./catalog.service');
const availability = require('./availability.service');
const { cents } = require('./reservation.service');

const FETCH_LIMIT = 5000;
const MAX_SUGGESTIONS = 8;
const MAX_ROOMS_PER_BOOKING = 10;
const SEARCH_KEYS = ['cidade', 'uf', 'bairro', 'checkin', 'checkout', 'hospedes'];

// Sem acento, minúsculas e espaços simples: "  UBERLÂNDIA " -> "uberlandia".
const normalize = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();
const money = value => (value / 100).toFixed(2);
const nights = (checkin, checkout) => Math.round((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86400000);
const isSearch = query => SEARCH_KEYS.some(key => query?.[key] !== undefined);

function matchesPlace(location, query) {
  if (!query.cidade) return true;
  if (!location) return false;
  return normalize(location.cidade) === normalize(query.cidade)
    && (!query.uf || location.uf === query.uf)
    && (!query.bairro || normalize(location.bairro) === normalize(query.bairro));
}

// Quarto mais barato que acomoda o grupo com os quartos livres no período.
function bestOffer(rooms, busy, guests, noites) {
  let best = null;
  for (const room of rooms) {
    const capacity = Number(room.capacidade);
    if (!(capacity >= 1)) continue;
    const quartos = Math.ceil(guests / capacity);
    if (quartos > MAX_ROOMS_PER_BOOKING || quartos > availability.free(room, busy.get(String(room.id_tipo_quarto)))) continue;
    let diaria;
    try { diaria = cents(room.valor_diaria); } catch { continue; }
    if (diaria <= 0) continue;
    const perNight = diaria * quartos;
    if (best && best.perNight <= perNight) continue;
    best = { perNight, room, quartos, diaria };
  }
  if (!best) return null;
  return {
    id_tipo_quarto: String(best.room.id_tipo_quarto), nome: best.room.nome, capacidade: Number(best.room.capacidade),
    quartos: best.quartos, valor_diaria: money(best.diaria), noites,
    total: noites ? money(best.perNight * noites) : null
  };
}

async function search(user, query) {
  const hotels = (await catalog.list('hoteis', user, { limit: FETCH_LIMIT, offset: 0 }))
    .filter(hotel => matchesPlace(hotel.localizacao, query));
  if (!hotels.length) return [];
  const ids = new Set(hotels.map(hotel => String(hotel.id_hotel)));
  const rooms = (await catalog.list('quartos', user, { limit: FETCH_LIMIT, offset: 0 }))
    .filter(room => ids.has(String(room.id_hotel)));
  const dated = Boolean(query.checkin && query.checkout);
  const busy = dated && rooms.length
    ? await availability.occupied(rooms.map(room => room.id_tipo_quarto), query.checkin, query.checkout)
    : new Map();
  const noites = dated ? nights(query.checkin, query.checkout) : null;
  const guests = query.hospedes ?? 1;
  const results = [];
  for (const hotel of hotels) {
    const oferta = bestOffer(rooms.filter(room => String(room.id_hotel) === String(hotel.id_hotel)), busy, guests, noites);
    if (oferta) results.push({ ...hotel, oferta });
  }
  // Mais barato primeiro; empate pelo mais recente, como no catálogo.
  results.sort((a, b) => cents(a.oferta.valor_diaria) * a.oferta.quartos - cents(b.oferta.valor_diaria) * b.oferta.quartos
    || Number(b.id_hotel) - Number(a.id_hotel));
  const offset = query.offset ?? 0;
  return results.slice(offset, offset + (query.limit ?? 100));
}

// GET /hoteis: com algum filtro de busca, responde os hotéis compatíveis; sem filtro, a lista de sempre.
async function list(user, query) {
  return isSearch(query) ? search(user, query) : catalog.list('hoteis', user, query);
}

function score(name, term) {
  const text = normalize(name);
  if (text.startsWith(term)) return 0;
  if (text.split(/[\s'()-]+/).some(word => word.startsWith(term))) return 1;
  return text.includes(term) ? 2 : null;
}

// Sugestões do campo Onde: só cidades e bairros com hotel publicado.
async function destinations(user, q) {
  const term = normalize(q);
  const hotels = await catalog.list('hoteis', user, { limit: FETCH_LIMIT, offset: 0 });
  const cities = new Map(), districts = new Map();
  for (const { localizacao: loc } of hotels) {
    if (!loc?.cidade || !loc?.uf) continue;
    const cityKey = `${normalize(loc.cidade)}|${loc.uf}`;
    const city = cities.get(cityKey) || { tipo: 'CIDADE', cidade: loc.cidade, uf: loc.uf, bairro: null, hoteis: 0 };
    city.hoteis += 1; cities.set(cityKey, city);
    if (loc.bairro) {
      const key = `${normalize(loc.bairro)}|${cityKey}`;
      const district = districts.get(key) || { tipo: 'BAIRRO', cidade: loc.cidade, uf: loc.uf, bairro: loc.bairro, hoteis: 0 };
      district.hoteis += 1; districts.set(key, district);
    }
  }
  const ranked = [];
  for (const city of cities.values()) {
    const s = score(city.cidade, term);
    if (s !== null) ranked.push({ item: city, s, group: 0 });
  }
  for (const district of districts.values()) {
    // "Uberl" também sugere os bairros de Uberlândia.
    const own = score(district.bairro, term), parent = score(district.cidade, term);
    const s = own ?? parent;
    if (s !== null) ranked.push({ item: district, s, group: own !== null ? 1 : 2 });
  }
  ranked.sort((a, b) => a.s - b.s || a.group - b.group || b.item.hoteis - a.item.hoteis
    || (a.item.bairro || a.item.cidade).localeCompare(b.item.bairro || b.item.cidade, 'pt-BR'));
  return ranked.slice(0, MAX_SUGGESTIONS).map(({ item }) => ({
    ...item, rotulo: item.bairro ? `${item.bairro}, ${item.cidade} - ${item.uf}` : `${item.cidade}, ${item.uf}`
  }));
}

module.exports = { list, search, destinations, normalize, bestOffer, matchesPlace, isSearch, MAX_SUGGESTIONS };
