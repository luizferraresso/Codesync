'use strict';
// Todos os nomes SQL são fixos e escolhidos por configuração interna.
const pool=require('../config/database');
const pro=require('./professional.repository');
const hotelFields=['nome','descricao','categoria','classificacao','comodidades','checkin_inicio','checkout_fim','email','telefone','publicar_email','publicar_telefone'];
const roomFields=['nome','tipo','descricao','capacidade','quantidade_camas','tamanho_m2','valor_diaria','quantidade_disponivel','status'];
async function insertHotel(data,tx){
  const fields=hotelFields.filter(k=>Object.hasOwn(data,k));
  const [result]=await tx.execute(`INSERT INTO tb_hotel (${fields.join(',')},status,estado_publicacao,publicado_legado) VALUES (${fields.map(()=>'?').join(',')},'INATIVO','RASCUNHO',0)`,fields.map(k=>data[k]));
  return String(result.insertId);
}
async function insertApplication(userId,hotelId,address,cnpj,linked,tx){
  const [r]=await tx.execute('INSERT INTO tb_solicitacao_hospedagem (id_usuario,id_hotel,endereco_rascunho,cnpj,vinculo_concedido) VALUES (?,?,?,?,?)',[userId,hotelId,address?JSON.stringify(address):null,cnpj??null,linked?1:0]);return String(r.insertId);
}
async function application(id,tx=pool,lock=false){const [rows]=await tx.execute(`SELECT * FROM tb_solicitacao_hospedagem WHERE id_solicitacao=?${lock?' FOR UPDATE':''}`,[id]);return rows[0]||null;}
async function applicationForHotel(hotelId,tx=pool){const [rows]=await tx.execute('SELECT * FROM tb_solicitacao_hospedagem WHERE id_hotel=?',[hotelId]);return rows[0]||null;}
async function listApplications(userId,{limit,offset},tx=pool){const [rows]=await tx.execute('SELECT id_solicitacao FROM tb_solicitacao_hospedagem WHERE id_usuario=? ORDER BY id_solicitacao DESC LIMIT ? OFFSET ?',[userId,String(limit),String(offset)]);return rows;}
async function updateApplication(id,address,cnpj,tx){
  if(address!==undefined)await tx.execute('UPDATE tb_solicitacao_hospedagem SET endereco_rascunho=?,atualizado_em=UTC_TIMESTAMP(6) WHERE id_solicitacao=?',[JSON.stringify(address),id]);
  if(cnpj!==undefined)await tx.execute('UPDATE tb_solicitacao_hospedagem SET cnpj=?,atualizado_em=UTC_TIMESTAMP(6) WHERE id_solicitacao=?',[cnpj,id]);
}
async function address(hotelId,tx=pool){const [rows]=await tx.execute('SELECT rua,numero,complemento,bairro,cidade,estado,cep,pais,latitude,longitude FROM tb_endereco WHERE id_hotel=?',[hotelId]);return rows[0]||null;}
async function saveAddress(hotelId,data,tx){
  await tx.execute(`INSERT INTO tb_endereco (id_hotel,rua,numero,complemento,bairro,cidade,estado,cep,pais,latitude,longitude) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE rua=VALUES(rua),numero=VALUES(numero),complemento=VALUES(complemento),bairro=VALUES(bairro),cidade=VALUES(cidade),estado=VALUES(estado),cep=VALUES(cep),pais=VALUES(pais),latitude=VALUES(latitude),longitude=VALUES(longitude)`,[hotelId,data.rua,data.numero,data.complemento??null,data.bairro??null,data.cidade,data.estado,data.cep,data.pais||'BR',data.latitude??null,data.longitude??null]);
}
async function rooms(hotelId,tx=pool,lock=false){const [rows]=await tx.execute(`SELECT * FROM tb_tipo_quarto WHERE id_hotel=? ORDER BY id_tipo_quarto${lock?' FOR UPDATE':''}`,[hotelId]);return rows;}
async function insertRoom(hotelId,data,tx){const fields=roomFields.filter(k=>Object.hasOwn(data,k));const [result]=await tx.execute(`INSERT INTO tb_tipo_quarto (id_hotel,${fields.join(',')},estado_publicacao,publicado_legado) VALUES (?,${fields.map(()=>'?').join(',')},'RASCUNHO',0)`,[hotelId,...fields.map(k=>data[k])]);return String(result.insertId);}
async function actor(id,tx=pool,lock=false){const [rows]=await tx.execute(`SELECT id_usuario,nome,tipo_usuario,status FROM tb_usuario WHERE id_usuario=?${lock?' FOR UPDATE':''}`,[id]);return rows[0]||null;}
async function photoCount(type,id,tx){const map={hoteis:['tb_imagem_hospedagem','id_hotel'],quartos:['tb_foto_tipo_quarto','id_tipo_quarto'],guias:['tb_foto_guia','id_guia']};if(!Object.hasOwn(map,type))throw Error('Tipo interno invalido');const [table,fk]=map[type];const [[row]]=await tx.execute(`SELECT COUNT(*) AS count FROM ${table} WHERE ${fk}=? AND excluida_em IS NULL AND storage_key IS NOT NULL`,[id]);return Number(row.count);}
async function getIdempotency(actorId,operation,key,tx){const [rows]=await tx.execute('SELECT request_fingerprint,result FROM tb_idempotencia_profissional WHERE actor_id=? AND operation=? AND idempotency_key=?',[actorId,operation,key]);return rows[0]||null;}
async function saveIdempotency(actorId,operation,key,fingerprint,result,tx){await tx.execute('INSERT INTO tb_idempotencia_profissional (actor_id,operation,idempotency_key,request_fingerprint,result) VALUES (?,?,?,?,?)',[actorId,operation,key,fingerprint,JSON.stringify(result)]);}
async function grantManager(applicationRow,tx){
  const user=await actor(applicationRow.id_usuario,tx,true);if(!user||user.status!=='ATIVO'||!['CLIENTE','GESTOR_HOSPEDAGEM','ADMIN'].includes(user.tipo_usuario))return null;
  if(user.tipo_usuario==='CLIENTE')await tx.execute("UPDATE tb_usuario SET tipo_usuario='GESTOR_HOSPEDAGEM',token_version=token_version+1 WHERE id_usuario=? AND tipo_usuario='CLIENTE'",[user.id_usuario]);
  if(user.tipo_usuario!=='ADMIN')await tx.execute(`INSERT INTO tb_admin_hotel (id_hotel,id_usuario,cnpj,ativo) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE ativo=1,data_desativacao=NULL`,[applicationRow.id_hotel,user.id_usuario,applicationRow.cnpj]);
  await tx.execute('UPDATE tb_solicitacao_hospedagem SET vinculo_concedido=1 WHERE id_solicitacao=?',[applicationRow.id_solicitacao]);
  const [links]=await tx.execute('SELECT id_admin_hotel FROM tb_admin_hotel WHERE id_hotel=? AND id_usuario=?',[applicationRow.id_hotel,user.id_usuario]);return {...user,linkId:links[0]?.id_admin_hotel||null};
}
async function queue({tipo,estado,limit,offset},tx=pool){
 const [rows]=await tx.execute(`SELECT * FROM (
 SELECT 'HOTEL' AS dominio,h.id_hotel AS id,h.nome,COALESCE(h.estado_publicacao,'APROVADA') AS estado,h.versao FROM tb_hotel h
 UNION ALL SELECT 'GUIA',g.id_guia,g.nome,COALESCE(g.estado_publicacao,IF(g.status_aprovacao='PENDENTE','ENVIADA',IF(g.status_aprovacao='APROVADO','APROVADA','REPROVADA'))),g.versao FROM tb_guia g
 ) AS cadastros WHERE (? IS NULL OR estado=?) AND (? IS NULL OR dominio=?) ORDER BY dominio,id DESC LIMIT ? OFFSET ?`,[estado||null,estado||null,tipo||null,tipo||null,String(limit),String(offset)]);return rows;
}
module.exports={insertHotel,insertApplication,application,applicationForHotel,listApplications,updateApplication,address,saveAddress,rooms,insertRoom,actor,photoCount,getIdempotency,saveIdempotency,grantManager,queue,updateVersioned:pro.updateVersioned,find:pro.find,ownGuide:pro.ownGuide,managesHotel:pro.managesHotel,listManagedHotels:pro.listManagedHotels};
