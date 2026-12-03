'use strict';
// Busca de hospedagens (Onde, Quando, Quem) e sugestões de destino.
// Tudo parte do catálogo público (hotéis e quartos publicados, DTOs sem dados internos).
const catalog = require('./catalog.service');
const availability = require('./availability.service');
const { cents } = require('./reservation.service');
const repository=require('../repositories/search.repository');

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

// Uma única elegibilidade para resultados, autocomplete e cards; sem teto global de 5.000.
// A leitura por chave mantém os lotes SQL/IN limitados e não corta cidades silenciosamente.
async function offers(user,query={}) {
  const dated = Boolean(query.checkin && query.checkout);
  const noites = dated ? nights(query.checkin, query.checkout) : null;
  const guests = query.hospedes ?? 1;
  const found=new Map();let after='0';
  const filters={...query,cidade:query.cidade?normalize(query.cidade):undefined,bairro:query.bairro?normalize(query.bairro):undefined,q:query.q?normalize(query.q):undefined};
  while(true) {
    const rows=await repository.candidates(filters,after);
    const busy=dated&&rows.length?await availability.occupied(rows.map(row=>String(row.id_tipo_quarto)),query.checkin,query.checkout):new Map();
    for(const row of rows) {
      const hotel=catalog.output('hoteis',row,user);
      if(!matchesPlace(hotel.localizacao,query))continue;
      const oferta=bestOffer([{...row,nome:row.quarto_nome}],busy,guests,noites);
      if(!oferta)continue;
      const key=String(row.id_hotel),prior=found.get(key);
      if(!prior||cents(oferta.valor_diaria)*oferta.quartos<cents(prior.oferta.valor_diaria)*prior.oferta.quartos)found.set(key,{...hotel,oferta});
    }
    if(rows.length<repository.PAGE_SIZE)break;
    const next=String(rows.at(-1).id_tipo_quarto);
    if(BigInt(next)<=BigInt(after))throw new Error('Paginacao interna da busca nao avancou');
    after=next;
  }
  return [...found.values()];
}
async function search(user, query) {
  const results=await offers(user,query);
  // Mais barato primeiro; empate pelo mais recente, como no catálogo.
  results.sort((a, b) => cents(a.oferta.valor_diaria) * a.oferta.quartos - cents(b.oferta.valor_diaria) * b.oferta.quartos
    || (BigInt(a.id_hotel)<BigInt(b.id_hotel)?1:BigInt(a.id_hotel)>BigInt(b.id_hotel)?-1:0));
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
async function destinations(user, q, filters={}) {
  const term = normalize(q);
  const hotels = await offers(user,{...filters,q});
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

async function cities(user,query={}) {
  const groups=new Map();
  for(const hotel of await offers(user,query)) {
    const loc=hotel.localizacao;
    if(!loc?.cidade||!loc.uf)continue;
    const key=`${normalize(loc.cidade)}|${loc.uf}`;
    const city=groups.get(key)||{chave:key,cidade:loc.cidade,uf:loc.uf,hoteis:0};
    city.hoteis++;groups.set(key,city);
  }
  const all=[...groups.values()].sort((a,b)=>a.cidade.localeCompare(b.cidade,'pt-BR',{sensitivity:'base'})||a.uf.localeCompare(b.uf));
  const limit=query.limit??24,offset=query.offset??0;
  return {items:all.slice(offset,offset+limit),total:all.length,limit,offset,hasMore:offset+limit<all.length};
}
module.exports = { list, search, destinations, cities, offers, normalize, bestOffer, matchesPlace, isSearch, MAX_SUGGESTIONS };
