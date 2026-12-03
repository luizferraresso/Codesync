'use strict';
const pool = require('../config/database');
// Disponibilidade por data (decisão de 03/12/2026): ocupam o quarto no período
// - reservas pagas (CONFIRMADA ou CONCLUIDA);
// - reservas PENDENTE criadas há menos de HOLD_MINUTES ou com link de pagamento PENDENTE
//   aberto há menos de LINK_MINUTES (30 min de validade do link + 5 de folga).
// Sobreposição: checkin da reserva < fim pedido E checkout da reserva > início pedido
// (o checkout de uma reserva pode ser o check-in da outra).
const HOLD_MINUTES = 60;
const LINK_MINUTES = 35;
const PAID = ['CONFIRMADA', 'CONCLUIDA'];

const placeholders = list => list.map(() => '?').join(',');

// lock=true: leitura com bloqueio compartilhado, que enxerga o último estado confirmado mesmo
// depois de a transação já ter lido outras tabelas (usado na reserva e no checkout, com o
// tipo de quarto já bloqueado por FOR UPDATE).
async function occupied(roomIds, checkin, checkout, { exclude = null, tx = pool, lock = false } = {}) {
  const ids = [...new Set(roomIds.map(String))];
  const result = new Map(ids.map(id => [id, 0]));
  if (!ids.length) return result;
  const params = [...ids, checkout, checkin];
  if (exclude) params.push(exclude);
  const [rows] = await tx.execute(
    `SELECT i.id_tipo_quarto, i.quantidade, r.id_reserva, s.codigo AS status_codigo,
            r.data_reserva > UTC_TIMESTAMP() - INTERVAL ${HOLD_MINUTES} MINUTE AS recente
     FROM tb_item_reserva i
     JOIN tb_reserva r ON r.id_reserva = i.id_reserva
     JOIN tb_status_reserva s ON s.id_status_reserva = r.id_status_reserva
     WHERE i.id_tipo_quarto IN (${placeholders(ids)}) AND r.checkin < ? AND r.checkout > ?
       AND s.codigo IN ('PENDENTE','CONFIRMADA','CONCLUIDA')${exclude ? ' AND r.id_reserva <> ?' : ''}
     ${lock ? 'FOR SHARE OF i, r' : ''}`, params);
  // Pendentes antigas só ocupam com link de pagamento ainda aberto.
  const old = [...new Set(rows.filter(row => row.status_codigo === 'PENDENTE' && !Number(row.recente)).map(row => String(row.id_reserva)))];
  const withLink = new Set();
  if (old.length) {
    const [links] = await tx.execute(
      `SELECT DISTINCT p.id_reserva FROM tb_pagamento p
       JOIN tb_status_pagamento sp ON sp.id_status_pagamento = p.id_status_pagamento
       WHERE p.id_reserva IN (${placeholders(old)}) AND sp.codigo = 'PENDENTE'
         AND p.criado_em > UTC_TIMESTAMP() - INTERVAL ${LINK_MINUTES} MINUTE
       ${lock ? 'FOR SHARE OF p' : ''}`, old);
    for (const link of links) withLink.add(String(link.id_reserva));
  }
  for (const row of rows) {
    const holds = PAID.includes(row.status_codigo) || Number(row.recente) || withLink.has(String(row.id_reserva));
    if (holds) {
      const id = String(row.id_tipo_quarto);
      result.set(id, result.get(id) + Number(row.quantidade));
    }
  }
  return result;
}

// Quartos livres de um tipo no período (nunca negativo).
function free(room, occupiedCount) {
  return Math.max(0, Number(room.quantidade_disponivel) - Number(occupiedCount || 0));
}

module.exports = { occupied, free, HOLD_MINUTES, LINK_MINUTES };
