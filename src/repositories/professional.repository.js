'use strict';
const pool = require('../config/database');
const {fail} = require('../utils/errors');
const MODELS = Object.freeze({
  hoteis:Object.freeze({table:'tb_hotel',pk:'id_hotel',domain:'HOTEL'}),
  quartos:Object.freeze({table:'tb_tipo_quarto',pk:'id_tipo_quarto',domain:'QUARTO'}),
  guias:Object.freeze({table:'tb_guia',pk:'id_guia',domain:'GUIA'})
});
function model(type) { if (!Object.hasOwn(MODELS,type)) fail(422,'RECURSO_INVALIDO','Recurso invalido'); return MODELS[type]; }
function published(alias) {
  if (!['h','q','g'].includes(alias)) throw new Error('Alias interno invalido');
  const restriction=require('../services/restriction.service');
  const allowed=alias==='g'?restriction.predicate('GUIA','g.id_guia'):restriction.predicate('HOTEL',`${alias}.id_hotel`);
  return `((${alias}.estado_publicacao='APROVADA' OR (${alias}.estado_publicacao IS NULL AND ${alias}.publicado_legado=1)) AND ${allowed})`;
}
async function find(type,id,executor=pool,lock=false) {
  const cfg=model(type);
  const [rows]=await executor.execute(`SELECT * FROM ${cfg.table} WHERE ${cfg.pk}=?${lock?' FOR UPDATE':''}`,[id]);
  return rows[0] || null;
}
async function ownGuide(userId,executor=pool,lock=false) {
  const [rows]=await executor.execute(`SELECT g.* FROM tb_guia g JOIN tb_usuario u ON u.id_usuario=g.id_usuario
    WHERE g.id_usuario=? AND u.status='ATIVO' AND u.tipo_usuario='GUIA'${lock?' FOR UPDATE':''}`,[userId]);
  return rows[0] || null;
}
async function managesHotel(userId,hotelId,executor=pool,lock=false) {
  const [rows]=await executor.execute(`SELECT a.id_admin_hotel FROM tb_admin_hotel a JOIN tb_usuario u ON u.id_usuario=a.id_usuario
    WHERE a.id_usuario=? AND a.id_hotel=? AND a.ativo=1 AND u.status='ATIVO' AND u.tipo_usuario='GESTOR_HOSPEDAGEM'${lock?' FOR SHARE':''}`,[userId,hotelId]);
  return rows.length>0;
}
async function listManagedHotels(userId,{limit=20,offset=0}={},executor=pool) {
  const [rows]=await executor.execute(`SELECT h.* FROM tb_hotel h JOIN tb_admin_hotel a ON a.id_hotel=h.id_hotel
    JOIN tb_usuario u ON u.id_usuario=a.id_usuario WHERE a.id_usuario=? AND a.ativo=1
    AND u.status='ATIVO' AND u.tipo_usuario='GESTOR_HOSPEDAGEM'
    ORDER BY h.id_hotel DESC LIMIT ? OFFSET ?`,[userId,String(limit),String(offset)]);
  return rows;
}
async function managedHotel(userId,hotelId,executor=pool,lock=false) {
  const [rows]=await executor.execute(`SELECT h.* FROM tb_hotel h JOIN tb_admin_hotel a ON a.id_hotel=h.id_hotel
    JOIN tb_usuario u ON u.id_usuario=a.id_usuario WHERE h.id_hotel=? AND a.id_usuario=? AND a.ativo=1
    AND u.status='ATIVO' AND u.tipo_usuario='GESTOR_HOSPEDAGEM'${lock?' FOR UPDATE':''}`,[hotelId,userId]);
  return rows[0]||null;
}
async function publicList(type,{limit=100,offset=0}={},executor=pool) {
  model(type);
  const queries={
    // Localização pública: só bairro, cidade e UF do endereço comercial aprovado (sem rua, número ou CEP).
    hoteis:`SELECT h.*,e.bairro AS localizacao_bairro,e.cidade AS localizacao_cidade,e.estado AS localizacao_uf
      FROM tb_hotel h LEFT JOIN tb_endereco e ON e.id_hotel=h.id_hotel
      WHERE h.status='ATIVO' AND ${published('h')} ORDER BY h.id_hotel DESC LIMIT ? OFFSET ?`,
    quartos:`SELECT q.* FROM tb_tipo_quarto q JOIN tb_hotel h ON h.id_hotel=q.id_hotel
      WHERE q.status='DISPONIVEL' AND h.status='ATIVO' AND ${published('q')} AND ${published('h')}
      ORDER BY q.id_tipo_quarto DESC LIMIT ? OFFSET ?`,
    guias:`SELECT g.* FROM tb_guia g LEFT JOIN tb_usuario u ON u.id_usuario=g.id_usuario
      WHERE g.status='ATIVO' AND g.status_aprovacao='APROVADO' AND ${published('g')}
      AND (g.tipo_guia='EXTERNO' OR (u.status='ATIVO' AND u.tipo_usuario='GUIA'))
      ORDER BY g.id_guia DESC LIMIT ? OFFSET ?`
  };
  const [rows]=await executor.execute(queries[type],[String(limit),String(offset)]);
  return rows;
}
async function publicItem(type,id,executor=pool) {
  model(type);
  const queries={
    hoteis:`SELECT h.* FROM tb_hotel h WHERE h.id_hotel=? AND h.status='ATIVO' AND ${published('h')}`,
    quartos:`SELECT q.* FROM tb_tipo_quarto q JOIN tb_hotel h ON h.id_hotel=q.id_hotel
      WHERE q.id_tipo_quarto=? AND q.status='DISPONIVEL' AND h.status='ATIVO' AND ${published('q')} AND ${published('h')}`,
    guias:`SELECT g.* FROM tb_guia g LEFT JOIN tb_usuario u ON u.id_usuario=g.id_usuario WHERE g.id_guia=?
      AND g.status='ATIVO' AND g.status_aprovacao='APROVADO' AND ${published('g')}
      AND (g.tipo_guia='EXTERNO' OR (u.status='ATIVO' AND u.tipo_usuario='GUIA'))`
  };
  const [rows]=await executor.execute(queries[type],[id]);
  return rows[0] || null;
}
async function publicLocation(hotelId,executor=pool) {
  const [rows]=await executor.execute('SELECT bairro AS localizacao_bairro,cidade AS localizacao_cidade,estado AS localizacao_uf FROM tb_endereco WHERE id_hotel=?',[hotelId]);
  return rows[0] || null;
}
async function activeGuide(userId,executor=pool) {
  const [rows]=await executor.execute("SELECT 1 FROM tb_usuario WHERE id_usuario=? AND status='ATIVO' AND tipo_usuario='GUIA'",[userId]);
  return rows.length>0;
}
async function updateVersioned(type,id,data,version,executor=pool) {
  const cfg=model(type);
  const allowed={
    hoteis:['nome','descricao','categoria','classificacao','comodidades','checkin_inicio','checkout_fim','email','telefone','publicar_email','publicar_telefone','status','id_rede','estado_publicacao','publicado_legado','motivo_reprovacao','data_decisao','admin_decisao_id'],
    quartos:['nome','tipo','descricao','capacidade','quantidade_camas','tamanho_m2','valor_diaria','quantidade_disponivel','status','estado_publicacao','publicado_legado','motivo_reprovacao','data_decisao','admin_decisao_id'],
    guias:['nome','descricao','especialidade','area_atuacao','servicos_oferecidos','valor_diaria','email','telefone','publicar_email','publicar_telefone','status','status_aprovacao','documento_identidade','estado_publicacao','publicado_legado','motivo_reprovacao','data_decisao','admin_decisao_id']
  }[type];
  if(Object.keys(data).some(key=>!allowed.includes(key))) throw new Error('Campo fora do mapeamento interno');
  const fields=allowed.filter(key=>Object.hasOwn(data,key));
  if(!fields.length)return 0;
  const [result]=await executor.execute(`UPDATE ${cfg.table} SET ${fields.map(key=>key+'=?').join(',')},versao=versao+1 WHERE ${cfg.pk}=? AND versao=?`,[...fields.map(key=>data[key]),id,version]);
  return result.affectedRows;
}
module.exports={model,find,ownGuide,managesHotel,listManagedHotels,managedHotel,publicList,publicItem,publicLocation,activeGuide,updateVersioned,published};
