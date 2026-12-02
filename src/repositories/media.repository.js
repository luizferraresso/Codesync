'use strict';
// Identificadores SQL exclusivamente destes mapas internos.
const pool = require('../config/database');
const configs = Object.freeze({
  HOTEL:Object.freeze({table:'tb_imagem_hospedagem',pk:'id_imagem',parent:'id_hotel',caption:'descricao',entity:'tb_hotel',entityPk:'id_hotel'}),
  QUARTO:Object.freeze({table:'tb_foto_tipo_quarto',pk:'id_foto',parent:'id_tipo_quarto',caption:'legenda',entity:'tb_tipo_quarto',entityPk:'id_tipo_quarto'}),
  GUIA:Object.freeze({table:'tb_foto_guia',pk:'id_foto',parent:'id_guia',caption:'legenda',entity:'tb_guia',entityPk:'id_guia'})
});
function config(domain) { if(!Object.hasOwn(configs,domain))throw new Error('Dominio de midia invalido');return configs[domain]; }
async function activeUser(userId,tx=pool,lock=false) {
  const [rows]=await tx.execute(`SELECT id_usuario,tipo_usuario,status FROM tb_usuario WHERE id_usuario=?${lock?' FOR SHARE':''}`,[userId]);
  return rows[0]||null;
}
async function parent(domain,id,tx=pool,lock=false) {
  const cfg=config(domain);
  const [rows]=await tx.execute(`SELECT * FROM ${cfg.entity} WHERE ${cfg.entityPk}=?${lock?' FOR UPDATE':''}`,[id]);
  return rows[0]||null;
}
async function ownGuide(userId,tx=pool) {
  const [rows]=await tx.execute('SELECT id_guia FROM tb_guia WHERE id_usuario=?',[userId]);return rows[0]?.id_guia||null;
}
async function application(id,tx=pool,lock=false) {
  const [rows]=await tx.execute(`SELECT id_usuario,id_hotel,vinculo_concedido FROM tb_solicitacao_hospedagem WHERE id_solicitacao=?${lock?' FOR SHARE':''}`,[id]);return rows[0]||null;
}
async function ownUnlinkedApplication(userId,hotelId,tx=pool) {
  const [rows]=await tx.execute('SELECT id_solicitacao FROM tb_solicitacao_hospedagem WHERE id_hotel=? AND id_usuario=? AND vinculo_concedido=0',[hotelId,userId]);return rows.length>0;
}
async function manager(userId,hotelId,tx=pool,lock=false) {
  const [rows]=await tx.execute(`SELECT id_admin_hotel FROM tb_admin_hotel WHERE id_usuario=? AND id_hotel=? AND ativo=1${lock?' FOR SHARE':''}`,[userId,hotelId]);return rows.length>0;
}
async function photos(domain,parentId,tx=pool,lock=false) {
  const c=config(domain);
  const [rows]=await tx.execute(`SELECT ${c.pk} AS id,${c.parent} AS parent_id,${c.caption} AS legenda,
    principal,ordem,storage_key,mime_type,bytes,largura,altura FROM ${c.table}
    WHERE ${c.parent}=? AND excluida_em IS NULL ORDER BY ordem,${c.pk}${lock?' FOR UPDATE':''}`,[parentId]);return rows;
}
async function photo(domain,id,tx=pool) {
  const c=config(domain);
  const [rows]=await tx.execute(`SELECT ${c.pk} AS id,${c.parent} AS parent_id,${c.caption} AS legenda,
    principal,ordem,storage_key,mime_type,bytes,largura,altura FROM ${c.table}
    WHERE ${c.pk}=? AND excluida_em IS NULL`,[id]);return rows[0]||null;
}
async function insert(domain,parentId,data,tx) {
  const c=config(domain);
  const [result]=await tx.execute(`INSERT INTO ${c.table}
    (${c.parent},url,${c.caption},principal,ordem,storage_key,mime_type,bytes,largura,altura,criado_por)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,[parentId,'/api/v1/media/'+domain,data.legenda??null,data.principal?1:0,data.ordem,
    data.storage_key,data.mime_type,data.bytes,data.largura,data.altura,data.criado_por]);return String(result.insertId);
}
async function update(domain,id,data,tx) {
  const c=config(domain);
  const [result]=await tx.execute(`UPDATE ${c.table} SET ${c.caption}=?,principal=?,ordem=? WHERE ${c.pk}=? AND excluida_em IS NULL`,[data.legenda??null,data.principal?1:0,data.ordem,id]);return result.affectedRows;
}
async function remove(domain,id,tx) { const c=config(domain);await tx.execute(`UPDATE ${c.table} SET excluida_em=UTC_TIMESTAMP(6),principal=0 WHERE ${c.pk}=?`,[id]); }
async function clearCovers(domain,parentId,tx) { const c=config(domain);await tx.execute(`UPDATE ${c.table} SET principal=0 WHERE ${c.parent}=? AND excluida_em IS NULL`,[parentId]); }
async function touch(domain,id,editorial,tx) {
  const c=config(domain);
  const extra=editorial?",estado_publicacao='RASCUNHO',publicado_legado=0"+(domain==='GUIA'?",status_aprovacao='PENDENTE'":''):'';
  await tx.execute(`UPDATE ${c.entity} SET versao=versao+1${extra} WHERE ${c.entityPk}=?`,[id]);
  if(domain==='QUARTO'&&editorial) {
    await tx.execute(`UPDATE tb_hotel h JOIN tb_tipo_quarto q ON q.id_hotel=h.id_hotel
      SET h.versao=h.versao+1,h.estado_publicacao='RASCUNHO',h.publicado_legado=0 WHERE q.id_tipo_quarto=?`,[id]);
  }
}
module.exports={config,activeUser,parent,ownGuide,application,ownUnlinkedApplication,manager,photos,photo,insert,update,remove,clearCovers,touch};
