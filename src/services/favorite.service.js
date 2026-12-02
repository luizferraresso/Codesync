'use strict';
const favorites = require('../repositories/favorite.repository');
const catalog = require('./catalog.service');
const { fail } = require('../utils/errors');
const MAX_FAVORITES = 200;
async function list(user) {
  return favorites.list(user.id_usuario);
}
async function add(user, hotelId) {
  // Só hospedagens publicadas podem ser favoritadas: rascunho, reprovada ou inativa responde 404.
  await catalog.get('hoteis', hotelId, user);
  if (await favorites.count(user.id_usuario) >= MAX_FAVORITES)
    fail(409, 'LIMITE_FAVORITOS', `Limite de ${MAX_FAVORITES} favoritos atingido`);
  await favorites.add(user.id_usuario, hotelId);
  return { id_hotel: String(hotelId), favorito: true };
}
async function remove(user, hotelId) {
  // Remoção idempotente e sem consulta ao catálogo: permite limpar favorito de hospedagem despublicada.
  await favorites.remove(user.id_usuario, hotelId);
  return { id_hotel: String(hotelId), favorito: false };
}
module.exports = { list, add, remove, MAX_FAVORITES };
