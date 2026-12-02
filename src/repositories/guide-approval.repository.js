'use strict';
const pool=require('../config/database');
async function listPending({limit=100,offset=0}={}) {
  const [rows]=await pool.execute(`SELECT * FROM tb_guia WHERE status_aprovacao = 'PENDENTE'
    AND (estado_publicacao='ENVIADA' OR (estado_publicacao IS NULL AND publicado_legado=1))
    ORDER BY criado_em ASC,id_guia ASC LIMIT ? OFFSET ?`,[String(limit),String(offset)]);
  return rows;
}
async function find(id,executor=pool,lock=false) {
  const [rows]=await executor.execute(`SELECT * FROM tb_guia WHERE id_guia = ?${lock?' FOR UPDATE':' LIMIT 1'}`,[id]);
  return rows[0] || null;
}
async function decide(id,decision,reason,executor=pool,version,actorId=null) {
  if(version===undefined) {
    const [result]=await executor.execute('UPDATE tb_guia SET status_aprovacao=?, motivo_reprovacao=? WHERE id_guia=?',[decision,reason,id]);
    return result.affectedRows;
  }
  const [result]=await executor.execute(`UPDATE tb_guia SET status_aprovacao=?,motivo_reprovacao=?,
    estado_publicacao=?,publicado_legado=0,data_decisao=UTC_TIMESTAMP(6),admin_decisao_id=?,versao=versao+1
    WHERE id_guia=? AND versao=?`,[decision,reason,decision==='APROVADO'?'APROVADA':'REPROVADA',actorId,id,version]);
  return result.affectedRows;
}
module.exports={listPending,find,decide};
