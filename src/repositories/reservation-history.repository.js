'use strict';
const pool = require('../config/database');
async function watermarks(id) {
  const [[row]] = await pool.execute(`SELECT
    COALESCE((SELECT MAX(id_reserva_status) FROM tb_reserva_status WHERE id_reserva=?),0) AS reserva,
    COALESCE((SELECT MAX(ps.id_pagamento_status) FROM tb_pagamento_status ps JOIN tb_pagamento p USING(id_pagamento) WHERE p.id_reserva=?),0) AS pagamento,
    COALESCE((SELECT MAX(h.id) FROM tb_estorno_historico h JOIN tb_estorno e USING(id_estorno) WHERE e.id_reserva=?),0) AS estorno`, [id, id, id]);
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value)]));
}
async function page(id, marks, cursor, limit) {
  const sql = `SELECT * FROM (
    SELECT 'RESERVA' AS fonte,h.id_reserva_status AS id,h.data_hora AS momento,s.codigo AS estado,
      NULL AS execucao,h.id_usuario AS ator,NULL AS valor,
      CASE h.observacao WHEN 'Guia aceitou o passeio; aguardando pagamento' THEN 'PASSEIO_ACEITO'
        WHEN 'Passeio solicitado; aguardando aceite do guia' THEN 'PASSEIO_SOLICITADO'
        WHEN 'Passeio recusado pelo guia' THEN 'PASSEIO_RECUSADO'
        WHEN 'Guia ja reservado nesta data' THEN 'PASSEIO_RECUSADO'
        WHEN 'Guia liberou a data antes do pagamento' THEN 'PASSEIO_LIBERADO_PELO_GUIA' ELSE NULL END AS acao,
      (h.observacao LIKE 'SIMULACAO LOCAL DE TESTE:%') AS simulacao
    FROM tb_reserva_status h JOIN tb_status_reserva s USING(id_status_reserva)
    WHERE h.id_reserva=? AND h.id_reserva_status<=?
    UNION ALL
    SELECT 'PAGAMENTO',h.id_pagamento_status,h.data_hora,s.codigo,NULL,h.id_usuario,p.valor,NULL,
      (h.observacao LIKE 'SIMULACAO LOCAL DE TESTE:%')
    FROM tb_pagamento_status h JOIN tb_pagamento p USING(id_pagamento) JOIN tb_status_pagamento s ON s.id_status_pagamento=h.id_status_pagamento
    WHERE p.id_reserva=? AND h.id_pagamento_status<=?
    UNION ALL
    SELECT 'ESTORNO',h.id,h.criado_em,h.decisao,h.execucao,h.id_ator,NULL,NULL,0
    FROM tb_estorno_historico h JOIN tb_estorno e USING(id_estorno) WHERE e.id_reserva=? AND h.id<=?
  ) historico`;
  const values = [id, marks.reserva, id, marks.pagamento, id, marks.estorno];
  const where = cursor ? ' WHERE (momento>? OR (momento=? AND (fonte>? OR (fonte=? AND id>?))))' : '';
  if (cursor) values.push(cursor.time, cursor.time, cursor.source, cursor.source, cursor.id);
  values.push(limit);
  const [rows] = await pool.query({ sql: sql + where + ' ORDER BY momento,fonte,id LIMIT ?', values, timeout: 3000 });
  return rows;
}
module.exports = { watermarks, page };
