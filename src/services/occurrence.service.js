'use strict';
const pool = require('../config/database');
const { fail } = require('../utils/errors');
const sql = require('../repositories/sql.repository');
const references = { CLIENTE:['id_usuario_alvo','tb_usuario','id_usuario'], HOTEL:['id_hotel_alvo','tb_hotel','id_hotel'], GUIA:['id_guia_alvo','tb_guia','id_guia'] };
async function list(user) {
  const admin = user.tipo_usuario === 'ADMIN';
  const [rows] = await pool.execute(`SELECT * FROM tb_ocorrencia
    ${admin ? '' : 'WHERE id_usuario = ?'} ORDER BY id_ocorrencia DESC LIMIT 100`, admin ? [] : [user.id_usuario]);
  return rows;
}
async function get(user,id) {
  const row = await sql.findById('tb_ocorrencia','id_ocorrencia',id);
  if (!row) fail(404,'NAO_ENCONTRADO','Ocorrencia nao encontrada');
  if (user.tipo_usuario !== 'ADMIN' && String(row.id_usuario) !== String(user.id_usuario))
    fail(403,'ACESSO_NEGADO','Ocorrencia de outro usuario');
  if (user.tipo_usuario==='ADMIN') {
    const [history]=await pool.execute('SELECT id_analise,versao,id_analista,status,analise,criado_em FROM tb_ocorrencia_analise WHERE id_ocorrencia=? ORDER BY versao',[id]);
    row.historico=history;
  }
  return row;
}
async function create(user, data) {
  const [column,table,pk] = references[data.tipo_alvo];
  const target = await sql.findById(table,pk,data.id_alvo);
  if (!target) fail(422,'ALVO_INVALIDO','Alvo da ocorrencia nao encontrado');
  if (data.tipo_alvo==='CLIENTE' && target.tipo_usuario!=='CLIENTE') fail(422,'ALVO_INVALIDO','O alvo deve possuir perfil CLIENTE');
  let linkedReservation = null;
  if (data.id_reserva_guia) {
    const guideBooking = await sql.findById('tb_reserva_guia','id_reserva_guia',data.id_reserva_guia);
    if (!guideBooking) fail(422,'REFERENCIA_INVALIDA','Reserva de guia nao encontrada');
    linkedReservation = guideBooking.id_reserva;
    if (data.id_reserva && String(data.id_reserva) !== String(linkedReservation))
      fail(422,'VINCULO_INVALIDO','Reservas informadas nao correspondem');
    if (data.tipo_alvo === 'GUIA' && String(guideBooking.id_guia) !== String(data.id_alvo))
      fail(422,'VINCULO_INVALIDO','Guia nao corresponde a reserva informada');
  }
  const reservationId = data.id_reserva || linkedReservation;
  if (reservationId) {
    const booking = await sql.findById('tb_reserva','id_reserva',reservationId);
    if (!booking) fail(422,'REFERENCIA_INVALIDA','Reserva nao encontrada');
    if (user.tipo_usuario !== 'ADMIN' && String(booking.id_usuario) !== String(user.id_usuario))
      fail(403,'ACESSO_NEGADO','Reserva de outro usuario');
    if (data.tipo_alvo === 'HOTEL') {
      const [items] = await pool.execute(`SELECT 1 FROM tb_item_reserva i
        JOIN tb_tipo_quarto q ON q.id_tipo_quarto=i.id_tipo_quarto
        WHERE i.id_reserva=? AND q.id_hotel=? LIMIT 1`,[reservationId,data.id_alvo]);
      if (!items.length) fail(422,'VINCULO_INVALIDO','Hospedagem nao pertence a reserva informada');
    }
    if (data.tipo_alvo === 'CLIENTE' && String(booking.id_usuario) !== String(data.id_alvo))
      fail(422,'VINCULO_INVALIDO','Cliente nao corresponde a reserva informada');
    if (data.tipo_alvo === 'GUIA' && !data.id_reserva_guia) {
      const [guides] = await pool.execute('SELECT 1 FROM tb_reserva_guia WHERE id_reserva=? AND id_guia=? LIMIT 1',
        [reservationId,data.id_alvo]);
      if (!guides.length) fail(422,'VINCULO_INVALIDO','Guia nao pertence a reserva informada');
    }
  }
  const id = await sql.create('tb_ocorrencia', {
    id_usuario: user.id_usuario,
    id_reserva: reservationId ?? null,
    id_reserva_guia: data.id_reserva_guia ?? null,
    tipo_alvo: data.tipo_alvo,
    [column]: data.id_alvo,
    tipo_ocorrencia: data.tipo_ocorrencia,
    descricao: data.descricao,
    status: 'ABERTA'
  });
  return get(user,id);
}
async function review(user,id,data) {
  if (user.tipo_usuario !== 'ADMIN') fail(403,'ACESSO_NEGADO','Revisao exige administrador');
  const workflow=require('./workflow.service');
  return workflow.mutate(user,'OCORRENCIA_ANALISADA',id,async(tx,record)=>{
    await workflow.admin(user,tx);
    const [[current]]=await tx.execute('SELECT * FROM tb_ocorrencia WHERE id_ocorrencia=? FOR UPDATE',[id]);
    if (!current) fail(404,'NAO_ENCONTRADO','Ocorrencia nao encontrada');
    await workflow.noSelfDecision(user,current,tx);
    // Reenvio idêntico da mesma versão não acrescenta outra decisão.
    const [[prior]]=await tx.execute('SELECT * FROM tb_ocorrencia_analise WHERE id_ocorrencia=? AND versao=?',[id,data.versao_esperada+1]);
    if (prior && String(prior.id_analista)===String(user.id_usuario) && prior.status===data.status && prior.analise===data.analise && Number(current.versao)===data.versao_esperada+1)
      return get(user,id);
    workflow.version(current,data.versao_esperada);
    if (current.status==='ENCERRADA') fail(409,'OCORRENCIA_ENCERRADA','Ocorrencia encerrada');
    const [[used]]=await tx.execute("SELECT 1 FROM tb_penalidade WHERE id_ocorrencia=? AND id_decisao IS NOT NULL AND status='ATIVA' AND (tipo<>'SUSPENSAO_TEMPORARIA' OR data_fim_suspensao>UTC_TIMESTAMP(6)) LIMIT 1",[id]);
    if (used) fail(409,'DECISAO_EM_USO','Revogue a penalidade antes de alterar esta decisao');
    await tx.execute('INSERT INTO tb_ocorrencia_analise (id_ocorrencia,versao,id_analista,status,analise) VALUES (?,?,?,?,?)',[id,Number(current.versao)+1,user.id_usuario,data.status,data.analise]);
    await tx.execute(`UPDATE tb_ocorrencia SET status=?,analise=?,id_usuario_analista=?,data_analise=UTC_TIMESTAMP(),versao=versao+1 WHERE id_ocorrencia=?`,[data.status,data.analise,user.id_usuario,id]);
    await record({status:{before:current.status,after:data.status},versao:{before:current.versao,after:Number(current.versao)+1},analise:{changed:true}});
    return get(user,id);
  },true);
}
const {wrap}=require('../audit/mutation');
module.exports={list,get,
  create:wrap(create,user=>({event:'OCORRENCIA_CRIADA',actor:user,identify:value=>value.id_ocorrencia})),
  review
};
