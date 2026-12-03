'use strict';
const pool = require('../config/database');
const { ApiError } = require('../utils/errors');
const { hotelSearch } = require('../validators/schemas');
const search = require('./search.service');
const normalize = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const reservationsAction = { label: 'Minhas reservas e reembolsos', href: '/app/reservations' };

// Dados privados são respondidos localmente: nunca enviados ao provedor de IA.
async function reservationReply(user, message) {
  const text = normalize(message);
  // Perguntas de procedimento ("como cancelar", "como funciona o reembolso") ficam com a FAQ;
  // "como está minha reserva?" é consulta de situação e precisa chegar aos dados do titular.
  const procedure = /como\s+(?:cancel|pag|funcion|solicit|fac|peco|alter)|cancel|reembolso|estorno/.test(text);
  if (procedure && !/status|situacao|aprovad|#|como\s+(?:esta|anda|ficou)/.test(text)) return null;
  if (!/reserv|pagamento|reembolso/.test(text) || !/minh|#\s*\d|reserva\s+\d/.test(text)) return null;
  const match = text.match(/(?:#|reserva\s+)\s*(\d{1,18})\b/);
  const [rows] = await pool.execute(`SELECT r.id_reserva, s.codigo AS status,
    (SELECT sp.codigo FROM tb_pagamento p JOIN tb_status_pagamento sp USING(id_status_pagamento)
     WHERE p.id_reserva=r.id_reserva ORDER BY p.id_pagamento DESC LIMIT 1) AS pagamento
    FROM tb_reserva r JOIN tb_status_reserva s USING(id_status_reserva)
    WHERE r.id_usuario=? ${match ? 'AND r.id_reserva=?' : ''}
    ORDER BY r.id_reserva DESC LIMIT 5`, match ? [user.id_usuario, match[1]] : [user.id_usuario]);
  const label = value => String(value).replace(/_/g, ' ').toLowerCase();
  return { modo: 'consulta', assunto: 'RESERVA',
    resposta: rows.length ? 'Situação registrada agora:\n' + rows.map(r => `Reserva #${r.id_reserva}: **${label(r.status)}**. Pagamento: **${r.pagamento ? label(r.pagamento) : 'não registrado'}**.`).join('\n') + '\nAbra a reserva para conferir o histórico e eventuais reembolsos.' : 'Não encontrei essa reserva na sua conta. Confira o número em Minhas reservas.',
    actions: rows.length ? rows.map(r => ({ label: `Ver reserva #${r.id_reserva}`, href: `/app/reservations/${r.id_reserva}` })) : [reservationsAction] };
}

async function searchReply(raw) {
  const parsed = hotelSearch.safeParse(raw);
  if (!parsed.success || !parsed.data.cidade || !parsed.data.checkin || !parsed.data.checkout || !parsed.data.hospedes)
    throw new ApiError(400, 'DADOS_INVALIDOS', 'Informe cidade, entrada, saída e hóspedes válidos.');
  const query = { ...parsed.data, limit: 5, offset: 0 };
  // Catálogo público mesmo quando o usuário autenticado é administrador.
  const hotels = await search.list(null, query);
  const params = new URLSearchParams();
  for (const key of ['cidade', 'uf', 'checkin', 'checkout', 'hospedes']) if (query[key] != null) params.set(key, String(query[key]));
  return { modo: 'consulta', assunto: 'HOSPEDAGEM',
    resposta: hotels.length ? `Encontrei estas opções para ${query.hospedes} hóspede(s), de ${query.checkin.split('-').reverse().join('/')} a ${query.checkout.split('-').reverse().join('/')}:\n` + hotels.map(h => `**${h.nome}** — R$ ${h.oferta.total} no período (${h.oferta.quartos} quarto(s)).`).join('\n') + '\nDisponibilidade consultada agora, sujeita a alteração até a confirmação.' : 'Não encontrei hospedagens disponíveis para esses filtros. Tente outras datas ou uma cidade próxima.',
    actions: [...hotels.map(h => ({ label: `Ver ${h.nome}`, href: `/app/hotel/${h.id_hotel}?${params}` })), { label: 'Ver busca completa', href: `/app/home?${params}` }] };
}
function actionsFor(message) {
  return /reserv|pagamento|reembolso|cancel/i.test(normalize(message)) ? [reservationsAction] : [{ label: 'Buscar hospedagens', href: '/app/home' }];
}
module.exports = { reservationReply, searchReply, actionsFor };
