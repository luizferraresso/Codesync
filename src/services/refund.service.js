'use strict';
const { randomUUID } = require('node:crypto');
const pool = require('../config/database');
const env = require('../config/env');
const mp = require('../integrations/mercadopago.client');
const reservations = require('../repositories/reservation.repository');
const tours = require('../repositories/tour.repository');
const professional = require('../repositories/professional.repository');
const workflow = require('./workflow.service');
const audit = require('./domain-audit.service');
const checkout = () => require('./checkout.service');
const { fail } = require('../utils/errors');
const same = workflow.same;
const publicFields=['id_estorno','id_reserva','id_pagamento','motivo','motivo_decisao','versao','valor_centavos','moeda','decisao','execucao','erro_codigo','criado_em','atualizado_em'];
const dto = row => row ? Object.fromEntries(publicFields.map(k=>[k,row[k]])) : null;
// O provedor não pode fazer um valor com fração de centavo passar por arredondamento.
function financialCents(value) {
  if (typeof value!=='number' || !Number.isFinite(value) || Math.abs(value*100-Math.round(value*100))>0.000001) return null;
  return checkout().cents(value);
}
async function authorized(user,id,tx=pool) {
  const r=await reservations.find(id,tx);
  if (!r) fail(404,'NAO_ENCONTRADO','Reserva nao encontrada');
  if (user.tipo_usuario==='ADMIN' || same(r.id_usuario,user.id_usuario)) return r;
  const [hotels]=await tx.execute('SELECT DISTINCT q.id_hotel FROM tb_item_reserva i JOIN tb_tipo_quarto q USING(id_tipo_quarto) WHERE i.id_reserva=?',[id]);
  if (user.tipo_usuario==='GESTOR_HOSPEDAGEM' && hotels.length===1 && await professional.managesHotel(user.id_usuario,hotels[0].id_hotel,tx)) return r;
  const tour=await tours.forReservation(id,tx);
  if (user.tipo_usuario==='GUIA' && tour) {
    const guide=await professional.ownGuide(user.id_usuario,tx);
    if (guide && same(guide.id_guia,tour.id_guia)) return r;
  }
  fail(404,'NAO_ENCONTRADO','Reserva nao encontrada');
}
async function get(user,reservaId) {
  await authorized(user,reservaId);
  const [[row]]=await pool.execute('SELECT * FROM tb_estorno WHERE id_reserva=? ORDER BY id_estorno DESC LIMIT 1',[reservaId]);
  return dto(row);
}
async function list(user) {
  if (user.tipo_usuario!=='ADMIN') fail(403,'ACESSO_NEGADO','Fila exige administrador');
  const [rows]=await pool.execute('SELECT * FROM tb_estorno ORDER BY id_estorno DESC LIMIT 100');
  return rows.map(dto);
}
async function detail(user,id) {
  if (user.tipo_usuario!=='ADMIN') fail(403,'ACESSO_NEGADO','Historico exige administrador');
  const row=await load(id);
  const [historico]=await pool.execute('SELECT id,id_ator,decisao,execucao,criado_em FROM tb_estorno_historico WHERE id_estorno=? ORDER BY id',[id]);
  return {...dto(row),historico};
}
function verifyPayment(payment,expected) {
  const amount=financialCents(payment.transaction_amount);
  if (!same(payment.id,expected.transacao_externa_id) || payment.external_reference!==checkout().reference(expected.id_pagamento)
    || payment.currency_id!=='BRL' || amount!==Number(expected.valor_centavos) || payment.live_mode!==Boolean(Number(expected.live_mode))
    || (expected.recebedor_id && !same(payment.collector_id,expected.recebedor_id))) fail(409,'PAGAMENTO_DIVERGENTE','Pagamento exige conciliacao administrativa');
}
async function history(row,user,tx,record) {
  await tx.execute('INSERT INTO tb_estorno_historico (id_estorno,id_ator,decisao,execucao) VALUES (?,?,?,?)',[row.id_estorno,user.id_usuario,row.decisao,row.execucao]);
  await record({id_estorno:{after:String(row.id_estorno)},decisao_estorno:{after:row.decisao},execucao_estorno:{after:row.execucao}},row.id_pagamento);
}
async function request(user,reservaId,data) {
  const r=await authorized(user,reservaId);
  const existing=await get(user,reservaId);
  if (existing) return existing;
  const [payments]=await pool.execute(`SELECT p.*,s.codigo AS status_codigo FROM tb_pagamento p JOIN tb_status_pagamento s USING(id_status_pagamento) WHERE p.id_reserva=? ORDER BY p.id_pagamento`,[reservaId]);
  const paid=payments.filter(p=>p.status_codigo==='APROVADO' && p.transacao_externa_id);
  if (paid.length!==1) fail(409,paid.length>1?'MULTIPLAS_COBRANCAS':'PAGAMENTO_NAO_REEMBOLSAVEL','Necessaria uma unica transacao aprovada e confirmada');
  const payment=paid[0], value=checkout().cents(payment.valor);
  if (!(value>0) || value!==checkout().cents(r.valor_total)) fail(409,'PAGAMENTO_NAO_REEMBOLSAVEL','Reserva sem valor confirmado');
  const external=await mp.getPayment(payment.transacao_externa_id);
  const expected={...payment,valor_centavos:value,live_mode:env.MP_EXPECTED_LIVE_MODE,recebedor_id:env.MP_EXPECTED_COLLECTOR_ID||null};
  verifyPayment(external,expected);
  if (!['approved','refunded'].includes(external.status)) fail(409,'PAGAMENTO_NAO_REEMBOLSAVEL','Pagamento nao esta capturado ou exige conciliacao');
  // Detecta outra cobrança aprovada, inclusive em tentativa anterior, sem estornar em lote.
  for (const p of payments) {
    const found=await mp.searchPayments(checkout().reference(p.id_pagamento));
    if (found.some(item=>checkout().evaluate([item],p)?.code==='APROVADO' && !same(item.id,payment.transacao_externa_id)))
      fail(409,'MULTIPLAS_COBRANCAS','Mais de uma cobranca aprovada; conciliacao administrativa necessaria');
  }
  return workflow.mutate(user,'PAGAMENTO_ESTORNO',payment.id_pagamento,async(tx,record)=>{
    await reservations.find(reservaId,tx,true);
    const [[prior]]=await tx.execute('SELECT * FROM tb_estorno WHERE id_pagamento=?',[payment.id_pagamento]);
    if (prior) return dto(prior);
    const current=await reservations.paymentById(payment.id_pagamento,reservaId,tx,true);
    if (current?.status_codigo!=='APROVADO' || !same(current.transacao_externa_id,payment.transacao_externa_id)) fail(409,'ESTADO_INVALIDO','Pagamento foi alterado');
    await authorized(user,reservaId,tx);
    const [insert]=await tx.execute(`INSERT INTO tb_estorno (id_reserva,id_pagamento,id_solicitante,motivo,valor_centavos,transacao_externa_id,recebedor_id,live_mode,chave_provedor)
      VALUES (?,?,?,?,?,?,?,?,?)`,[reservaId,payment.id_pagamento,user.id_usuario,data.motivo,value,payment.transacao_externa_id,external.collector_id,external.live_mode,randomUUID()]);
    const [[row]]=await tx.execute('SELECT * FROM tb_estorno WHERE id_estorno=?',[String(insert.insertId)]);
    await history(row,user,tx,record); return dto(row);
  });
}
async function load(id,tx=pool,lock=false) {
  const [[row]]=await tx.execute(`SELECT * FROM tb_estorno WHERE id_estorno=?${lock?' FOR UPDATE':''}`,[id]);
  if (!row) fail(404,'NAO_ENCONTRADO','Pedido de estorno nao encontrado');
  return row;
}
async function decide(user,id,data) {
  return workflow.mutate(user,'PAGAMENTO_ESTORNO',null,async(tx,record)=>{
    await workflow.admin(user,tx);
    const row=await load(id,tx,true);
    const reservation=await reservations.find(row.id_reserva,tx);
    if (same(row.id_solicitante,user.id_usuario) || same(reservation.id_usuario,user.id_usuario)) fail(403,'CONFLITO_INTERESSE','Outro administrador deve decidir este pedido');
    // Um gestor/guia ligado ao próprio serviço também não pode autorizar.
    const [own]=await tx.execute(`SELECT 1 FROM tb_item_reserva i JOIN tb_tipo_quarto q USING(id_tipo_quarto)
      JOIN tb_admin_hotel a ON a.id_hotel=q.id_hotel AND a.ativo=1 WHERE i.id_reserva=? AND a.id_usuario=?
      UNION ALL SELECT 1 FROM tb_reserva_guia rg JOIN tb_guia g USING(id_guia) WHERE rg.id_reserva=? AND g.id_usuario=?`,[row.id_reserva,user.id_usuario,row.id_reserva,user.id_usuario]);
    if (own.length) fail(403,'CONFLITO_INTERESSE','Outro administrador deve decidir este pedido');
    if (row.decisao===data.decisao && row.motivo_decisao===data.motivo) return dto(row);
    workflow.version(row,data.versao_esperada);
    if (row.decisao==='APROVADA') fail(409,'ESTADO_INVALIDO','Pedido ja autorizado; use conciliacao');
    await tx.execute('UPDATE tb_estorno SET decisao=?,motivo_decisao=?,id_admin=?,versao=versao+1 WHERE id_estorno=?',[data.decisao,data.motivo,user.id_usuario,id]);
    const next={...row,decisao:data.decisao,versao:Number(row.versao)+1};
    await history(next,user,tx,record); return dto(await load(id,tx));
  });
}
// Recuperação explícita e durável: POST /executar pode retomar intenções; POST /conciliar só consulta.
// Nunca existe Promise após a resposta HTTP nem chamada financeira dentro de uma transação SQL.
async function execute(user,id,reconcileOnly=false) {
  const intent=await workflow.mutate(user,'PAGAMENTO_ESTORNO',null,async(tx,record)=>{
    await workflow.admin(user,tx);
    const row=await load(id,tx,true);
    if (row.decisao!=='APROVADA') fail(409,'AUTORIZACAO_OBRIGATORIA','Pedido ainda nao autorizado');
    if (row.execucao==='CONFIRMADA') return row;
    if (row.lease_ate && checkout().timeOf(row.lease_ate)>Date.now()) fail(409,'ESTORNO_EM_ANDAMENTO','Estorno em processamento; aguarde');
    // Uma divergência financeira só permite consulta, nunca novo envio.
    if (row.execucao==='CONCILIACAO_NECESSARIA' && !reconcileOnly) fail(409,'CONCILIACAO_NECESSARIA','Use a consulta de conciliacao; nenhum novo estorno sera enviado');
    const attempt=randomUUID();
    await tx.execute("UPDATE tb_estorno SET execucao='PROCESSANDO',tentativa=?,lease_ate=UTC_TIMESTAMP(6)+INTERVAL 2 MINUTE,versao=versao+1 WHERE id_estorno=?",[attempt,id]);
    const next={...row,tentativa:attempt,execucao:'PROCESSANDO'};
    await history(next,user,tx,record); return next;
  });
  if (intent.execucao==='CONFIRMADA') return dto(intent);
  let outcome={execucao:'RESULTADO_DESCONHECIDO',erro_codigo:null}, refund=null;
  try {
    const payment=await mp.getPayment(intent.transacao_externa_id);
    verifyPayment(payment,intent);
    const refunds=await mp.listRefunds(intent.transacao_externa_id);
    if (refunds.some(item=>!same(item.payment_id,intent.transacao_externa_id) || financialCents(item.amount)===null)) fail(409,'REFUND_DIVERGENTE','Recursos de reembolso divergentes');
    const live=refunds.filter(item=>!['rejected','cancelled'].includes(item.status));
    const returned=financialCents(payment.transaction_amount_refunded ?? 0);
    if (live.length===1 && live[0].status==='approved' && financialCents(live[0].amount)===Number(intent.valor_centavos)) refund=live[0];
    else if (live.length || returned!==0 || payment.status!=='approved') fail(409,'CONCILIACAO_NECESSARIA','Devolucao parcial, contestacao ou recurso pendente exige conciliacao');
    else if (!reconcileOnly) refund=await mp.createRefund(intent.transacao_externa_id,intent.chave_provedor);
    if (refund) {
      // Reconsulta os dois recursos: resposta de criação isolada não confirma o efeito.
      const verified=await mp.getRefund(intent.transacao_externa_id,refund.id);
      const updated=await mp.getPayment(intent.transacao_externa_id);
      verifyPayment(updated,intent);
      if (!same(verified.id,refund.id) || !same(verified.payment_id,intent.transacao_externa_id) || verified.status!=='approved'
        || financialCents(verified.amount)!==Number(intent.valor_centavos) || updated.status!=='refunded'
        || financialCents(updated.transaction_amount_refunded)!==Number(intent.valor_centavos)) fail(409,'REFUND_DIVERGENTE','Confirmacao do reembolso exige conciliacao');
      refund=verified;outcome={execucao:'CONFIRMADA',erro_codigo:null};
    }
  } catch(error) {
    if (!error.status) throw error;
    outcome={execucao:error.status===409?'CONCILIACAO_NECESSARIA':!error.ambiguous&&(error.code==='PROVEDOR_RECUSOU'||error.code==='PROVEDOR_CREDENCIAL_INVALIDA')?'FALHA':'RESULTADO_DESCONHECIDO',erro_codigo:error.providerCode?`MP_${error.providerCode}`:error.code};
  }
  return workflow.mutate(user,'PAGAMENTO_ESTORNO',intent.id_pagamento,async(tx,record)=>{
    await workflow.admin(user,tx);
    // Liberação do passeio conserva guia -> reserva -> contratação.
    const tour=await tours.forReservation(intent.id_reserva,tx);
    if (tour) await tours.lockGuide(tour.id_guia,tx);
    const r=await reservations.find(intent.id_reserva,tx,true);
    const row=await load(id,tx,true);
    if (row.execucao==='CONFIRMADA' || row.tentativa!==intent.tentativa) return dto(row);
    if (outcome.execucao==='CONFIRMADA') {
      const p=await reservations.paymentById(row.id_pagamento,row.id_reserva,tx,true);
      if (!['APROVADO','ESTORNADO'].includes(p.status_codigo)) fail(409,'ESTADO_INVALIDO','Pagamento exige conciliacao local');
      const status=await reservations.paymentStatusId('ESTORNADO',tx);
      await tx.execute('UPDATE tb_pagamento SET id_status_pagamento=? WHERE id_pagamento=?',[status,p.id_pagamento]);
      await tx.execute('INSERT INTO tb_pagamento_status (id_pagamento,id_status_pagamento,id_usuario,observacao) VALUES (?,?,?,?)',[p.id_pagamento,status,user.id_usuario,'Estorno total confirmado pelo provedor; credito bancario depende do meio de pagamento']);
      const cancelled=await reservations.statusId('CANCELADA',tx);
      await tx.execute('UPDATE tb_reserva SET id_status_reserva=?,requer_revisao=0 WHERE id_reserva=?',[cancelled,row.id_reserva]);
      await tx.execute('INSERT INTO tb_reserva_status (id_reserva,id_status_reserva,id_usuario,observacao) VALUES (?,?,?,?)',[row.id_reserva,cancelled,user.id_usuario,'Reserva cancelada apos estorno total confirmado']);
      await tours.cancelForReservation(row.id_reserva,tx);
      await audit.record({event:'RESERVA_CANCELADA',entityId:row.id_reserva,safeChanges:{id_status_reserva:{before:r.id_status_reserva,after:cancelled}}},tx);
      // Estoque é calculado por data: nenhuma quantidade é incrementada.
    }
    await tx.execute('UPDATE tb_estorno SET execucao=?,erro_codigo=?,refund_externo_id=COALESCE(?,refund_externo_id),lease_ate=NULL,versao=versao+1 WHERE id_estorno=?',[outcome.execucao,outcome.erro_codigo,outcome.execucao==='CONFIRMADA'?refund.id:null,id]);
    const next=await load(id,tx);await history(next,user,tx,record);return dto(next);
  });
}
module.exports={request,get,list,detail,decide,execute,verifyPayment,dto};
