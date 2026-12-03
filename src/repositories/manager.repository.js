'use strict';
const pool=require('../config/database');
async function attach(hotelId,userId,cnpj) {
  if(cnpj===undefined) await pool.execute(`INSERT INTO tb_admin_hotel (id_hotel,id_usuario,ativo)
    VALUES (?,?,1) ON DUPLICATE KEY UPDATE ativo=1,data_desativacao=NULL`,[hotelId,userId]);
  else await pool.execute(`INSERT INTO tb_admin_hotel (id_hotel,id_usuario,cnpj,ativo)
    VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE ativo=1,data_desativacao=NULL,cnpj=?`,[hotelId,userId,cnpj,cnpj]);
}
async function detach(hotelId,userId) {
  const [result]=await pool.execute(`UPDATE tb_admin_hotel SET ativo=0,data_desativacao=CURRENT_TIMESTAMP
    WHERE id_hotel=? AND id_usuario=? AND ativo=1`,[hotelId,userId]);
  return result.affectedRows;
}
async function identify(hotelId,userId,executor=pool) {
  const [rows]=await executor.execute('SELECT id_admin_hotel FROM tb_admin_hotel WHERE id_hotel=? AND id_usuario=? FOR UPDATE',[hotelId,userId]);
  return rows[0]?.id_admin_hotel ?? null;
}
module.exports={attach,detach,identify};
