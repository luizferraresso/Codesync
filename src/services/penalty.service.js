'use strict';
const pool = require('../config/database');
const workflow = require('./workflow.service');
const restrictions = require('./restriction.service');
const { fail } = require('../utils/errors');
function output(p,o) {
  return {id_penalidade:String(p.id_penalidade),id_ocorrencia:String(p.id_ocorrencia),versao:Number(p.versao),tipo:p.tipo,motivo:p.descricao,
    data_aplicacao:p.data_aplicacao,data_fim_suspensao:p.data_fim_suspensao,status:p.status,motivo_revogacao:p.motivo_revogacao??null,
    tipo_alvo:o.tipo_alvo,id_usuario_alvo:o.id_usuario_alvo,id_hotel_alvo:o.id_hotel_alvo,id_guia_alvo:o.id_guia_alvo};
}
async function apply(user, occurrenceId, data) {
  return workflow.mutate(user,'PENALIDADE_CRIADO',null,async (tx,record) => {
    await workflow.admin(user,tx);
    const [[o]] = await tx.execute('SELECT * FROM tb_ocorrencia WHERE id_ocorrencia=? FOR UPDATE',[occurrenceId]);
    if (!o) fail(404,'NAO_ENCONTRADO','Ocorrencia nao encontrada');
    await workflow.noSelfDecision(user,o,tx);
    const [[decision]] = await tx.execute('SELECT * FROM tb_ocorrencia_analise WHERE id_ocorrencia=? AND versao=?',[occurrenceId,data.versao_esperada]);
    if (!decision || decision.status!=='PROCEDENTE') fail(409,'DECISAO_HUMANA_OBRIGATORIA','Analise humana procedente desta versao e obrigatoria');
    const [[prior]] = await tx.execute('SELECT * FROM tb_penalidade WHERE id_decisao=?',[decision.id_analise]);
    if (prior) {
      if (prior.tipo!==data.tipo || prior.descricao!==data.motivo || (prior.data_fim_suspensao||null)!==(data.fim ? new Date(data.fim).toISOString().slice(0,19).replace('T',' ') : null))
        fail(409,'DECISAO_JA_UTILIZADA','Esta decisao ja possui uma penalidade');
      return output(prior,o);
    }
    workflow.version(o,data.versao_esperada);
    if (o.status!=='PROCEDENTE') fail(409,'DECISAO_HUMANA_OBRIGATORIA','Ocorrencia precisa estar procedente');
    if (o.tipo_alvo==='CLIENTE') {
      const [[target]] = await tx.execute('SELECT tipo_usuario FROM tb_usuario WHERE id_usuario=? FOR SHARE',[o.id_usuario_alvo]);
      if (target?.tipo_usuario!=='CLIENTE') fail(422,'ALVO_INVALIDO','O alvo deve possuir perfil CLIENTE');
    }
    let end = null;
    if (data.tipo==='SUSPENSAO_TEMPORARIA') {
      const time=Date.parse(data.fim||'');
      if (!Number.isFinite(time) || time<=Date.now()) fail(422,'PERIODO_INVALIDO','Suspensao exige termino futuro com fuso explicito');
      end=new Date(time).toISOString().slice(0,19).replace('T',' ');
    } else if (data.fim) fail(422,'PERIODO_INVALIDO','Termino e exclusivo de suspensao temporaria');
    const [result] = await tx.execute(`INSERT INTO tb_penalidade (id_ocorrencia,id_decisao,id_usuario_penalizador,tipo,descricao,data_fim_suspensao)
      SELECT ?,?,?,?,?,? WHERE ? IS NULL OR ?>UTC_TIMESTAMP()`,[occurrenceId,decision.id_analise,user.id_usuario,data.tipo,data.motivo,end,end,end]);
    if (!result.affectedRows) fail(422,'PERIODO_INVALIDO','Suspensao exige termino posterior ao inicio');
    const id=String(result.insertId);
    await record({id_ocorrencia:{after:occurrenceId},id_decisao:{after:String(decision.id_analise)},tipo:{after:data.tipo},status:{after:'ATIVA'},data_fim_suspensao:{after:end}},id);
    return output((await tx.execute('SELECT * FROM tb_penalidade WHERE id_penalidade=?',[id]))[0][0],o);
  },true);
}
async function revoke(user,id,data) {
  return workflow.mutate(user,'PENALIDADE_ENCERRADO',id,async (tx,record)=>{
    await workflow.admin(user,tx);
    const [[p]] = await tx.execute('SELECT * FROM tb_penalidade WHERE id_penalidade=? FOR UPDATE',[id]);
    if (!p) fail(404,'NAO_ENCONTRADO','Penalidade nao encontrada');
    const [[o]] = await tx.execute('SELECT * FROM tb_ocorrencia WHERE id_ocorrencia=?',[p.id_ocorrencia]);
    await workflow.noSelfDecision(user,o,tx);
    if (p.status==='REVOGADA' && p.motivo_revogacao===data.motivo) return output(p,o);
    workflow.version(p,data.versao_esperada);
    if (p.status!=='ATIVA') fail(409,'ESTADO_INVALIDO','Penalidade nao esta ativa');
    await tx.execute("UPDATE tb_penalidade SET status='REVOGADA',revogada_em=UTC_TIMESTAMP(6),revogada_por=?,motivo_revogacao=?,versao=versao+1 WHERE id_penalidade=?",[user.id_usuario,data.motivo,id]);
    await record({status:{before:p.status,after:'REVOGADA'},versao:{before:p.versao,after:Number(p.versao)+1},motivo_revogacao:{changed:true}});
    return output({...p,status:'REVOGADA',motivo_revogacao:data.motivo,versao:Number(p.versao)+1},o);
  },true);
}
async function list(user) {
  const admin=user.tipo_usuario==='ADMIN';
  const [rows]=await pool.execute(`SELECT p.id_penalidade,p.id_ocorrencia,p.tipo,p.descricao AS motivo,p.data_aplicacao,p.data_fim_suspensao,
    p.versao,CASE WHEN p.status='ATIVA' AND p.tipo='SUSPENSAO_TEMPORARIA' AND p.data_fim_suspensao<=UTC_TIMESTAMP(6) THEN 'CUMPRIDA' ELSE p.status END AS status,
    o.tipo_alvo,o.id_usuario_alvo,o.id_hotel_alvo,o.id_guia_alvo,p.motivo_revogacao
    FROM tb_penalidade p JOIN tb_ocorrencia o USING(id_ocorrencia) WHERE p.id_decisao IS NOT NULL
    ${admin?'':`AND (o.id_usuario_alvo=? OR o.id_hotel_alvo IN (SELECT id_hotel FROM tb_admin_hotel WHERE id_usuario=? AND ativo=1)
    OR o.id_guia_alvo IN (SELECT id_guia FROM tb_guia WHERE id_usuario=?))`} ORDER BY p.id_penalidade DESC LIMIT 100`,admin?[]:[user.id_usuario,user.id_usuario,user.id_usuario]);
  return rows;
}
module.exports={apply,revoke,list};
