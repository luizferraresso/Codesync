'use strict';
const crypto = require('crypto');
const pool = require('../config/database');
const reservations = require('../repositories/reservation.repository');
const { fail } = require('../utils/errors');
const availability = require('./availability.service');
// Passeios com guia aparecem com o bloco `passeio` (require tardio: tour.service usa cents daqui).
const tourService = () => require('./tour.service');
async function list(user) { return tourService().attach(await reservations.listFor(user)); }
async function get(user,id) {
  const r = await reservations.find(id);
  if (!r) fail(404,'NAO_ENCONTRADO','Reserva nao encontrada');
  if (user.tipo_usuario !== 'ADMIN' && String(r.id_usuario) !== String(user.id_usuario)) fail(403,'ACESSO_NEGADO','Reserva de outro usuario');
  return r;
}
// Reserva paga: o cliente passa a ver o endereço completo e o contato do hotel (antes, só bairro/cidade/UF).
const PAID = ['CONFIRMADA','CONCLUIDA'];
function stayView(row, status) {
  if (!row) return null;
  const paid = PAID.includes(status);
  return {
    id_hotel: String(row.id_hotel), nome: row.nome, checkin_inicio: row.checkin_inicio ?? null, checkout_fim: row.checkout_fim ?? null,
    localizacao: row.cidade && row.estado ? {bairro: row.bairro ?? null, cidade: row.cidade, uf: row.estado} : null,
    endereco: paid && row.rua ? {rua: row.rua, numero: row.numero, complemento: row.complemento ?? null, bairro: row.bairro ?? null,
      cidade: row.cidade, uf: row.estado, cep: row.cep} : null,
    contato: paid ? {telefone: row.telefone ?? null, email: row.email ?? null} : null
  };
}
async function detail(user,id) {
  const r = await get(user,id);
  const [withTour] = await tourService().attach([r]);
  const itens = await reservations.items(id);
  const paid = PAID.includes(r.status_codigo);
  return {...withTour, itens,
    hospedagem: itens?.length ? stayView(await reservations.stay(id), r.status_codigo) : null,
    pago_em: paid ? (await reservations.approvedAt(id)) ?? null : null};
}
const MAX_NOITES = 30;
const nights = (checkin,checkout) => Math.round((Date.parse(checkout+'T00:00:00Z')-Date.parse(checkin+'T00:00:00Z'))/86400000);
// DECIMAL(12,2) chega como texto; tudo é calculado em centavos inteiros.
function cents(value) {
  const text = String(value);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) throw new Error('Valor monetario invalido');
  const [whole,fraction=''] = text.split('.');
  return Number(whole)*100 + Number(fraction.padEnd(2,'0'));
}
const money = value => (value/100).toFixed(2);
const isPublished = (estado,legado) => estado === 'APROVADA' || (estado === null && Boolean(Number(legado)));
// Cotação no servidor: quarto e hotel publicados, capacidade e vaga no período.
// O tipo de quarto fica bloqueado até o fim da transação: duas reservas do último quarto
// são atendidas uma de cada vez, e a segunda recebe 409.
async function quote(data,tx) {
  const room = await reservations.roomForBooking(data.id_tipo_quarto,tx,true);
  if (!room || room.status !== 'DISPONIVEL' || room.hotel_status !== 'ATIVO'
    || !isPublished(room.estado_publicacao,room.publicado_legado)
    || !isPublished(room.hotel_estado_publicacao,room.hotel_publicado_legado))
    fail(404,'QUARTO_INDISPONIVEL','Quarto nao encontrado ou nao publicado');
  await require('./restriction.service').assertAllowed('HOTEL',room.id_hotel,tx);
  const quantidade = data.quantidade_quartos ?? 1;
  if (Number(room.quantidade_disponivel) < quantidade) fail(409,'QUARTO_SEM_VAGA','Nao ha quartos suficientes deste tipo');
  if (Number(room.capacidade)*quantidade < data.quantidade_hospedes) fail(422,'CAPACIDADE_EXCEDIDA','Hospedes acima da capacidade do quarto');
  const noites = nights(data.checkin,data.checkout);
  if (noites > MAX_NOITES) fail(422,'PERIODO_INVALIDO',`A reserva pode ter no maximo ${MAX_NOITES} noites`);
  const busy = await availability.occupied([room.id_tipo_quarto],data.checkin,data.checkout,{tx,lock:true});
  if (availability.free(room,busy.get(String(room.id_tipo_quarto))) < quantidade)
    fail(409,'QUARTO_SEM_VAGA','Nao ha quartos livres deste tipo nessas datas');
  const diaria = cents(room.valor_diaria);
  const total = diaria*noites*quantidade;
  if (total <= 0) fail(422,'VALOR_INVALIDO','Quarto sem valor de diaria');
  if (total > 999999999999) fail(422,'VALOR_INVALIDO','Valor total acima do limite');
  return {room,quantidade,diaria:money(diaria),total:money(total)};
}
async function create(user,data) {
  // PENDENTE = reserva aguardando pagamento. Sem quarto, continua um rascunho de total zero.
  if (data.checkin <= new Date().toISOString().slice(0,10)) fail(422,'DATA_INVALIDA','Check-in precisa ser futuro');
  const tx = await pool.getConnection();
  let id;
  try {
    await tx.beginTransaction();
    await require('./restriction.service').guard(tx);
    await require('./restriction.service').assertAllowed('CLIENTE',user.id_usuario,tx);
    // Primeiro o bloqueio do quarto (antes de qualquer outra leitura da transação).
    const priced = data.id_tipo_quarto ? await quote(data,tx) : null;
    const status = await reservations.statusId('PENDENTE',tx);
    const code = `HJ-${crypto.randomUUID().replace(/-/g,'').slice(0,24).toUpperCase()}`;
    const [result] = await tx.execute(
      `INSERT INTO tb_reserva (id_usuario,id_status_reserva,codigo_confirmacao,checkin,checkout,quantidade_hospedes,valor_total,taxas,observacoes)
       VALUES (?,?,?,?,?,?,?,0,?)`,
      [user.id_usuario,status,code,data.checkin,data.checkout,data.quantidade_hospedes,priced ? priced.total : 0,data.observacoes ?? null]
    );
    id = String(result.insertId);
    if (priced) await tx.execute(`INSERT INTO tb_item_reserva (id_reserva,id_tipo_quarto,quantidade,valor_diaria,valor_total)
      VALUES (?,?,?,?,?)`,[id,priced.room.id_tipo_quarto,priced.quantidade,priced.diaria,priced.total]);
    await tx.execute(`INSERT INTO tb_reserva_status (id_reserva,id_status_reserva,id_usuario,observacao)
      VALUES (?,?,?,?)`,[id,status,user.id_usuario,priced ? 'Reserva com quarto criada; aguardando pagamento' : 'Rascunho pendente criado pela API']);
    await require('./reservation-context.service').capture(id,tx);
    await tx.commit();
  } catch(err) { await tx.rollback(); throw err; }
  finally { tx.release(); }
  return detail(user,id);
}
async function patch(user,id,data) {
  const current = await get(user,id);
  if (current.status_codigo !== 'PENDENTE') fail(409,'ESTADO_INVALIDO','Somente rascunhos pendentes podem ser alterados');
  if (!Object.keys(data).length) fail(422,'DADOS_INVALIDOS','Envie algum campo');
  await pool.execute('UPDATE tb_reserva SET observacoes = ? WHERE id_reserva = ?', [data.observacoes ?? null,id]);
  return get(user,id);
}
async function cancelPendingDraft(user,id) {
  // Intencionalmente NAO cancela reservas confirmadas nem executa estorno.
  const tx = await pool.getConnection();
  try {
    await tx.beginTransaction();
    const r = await reservations.find(id,tx,true);
    if (!r) fail(404,'NAO_ENCONTRADO','Reserva nao encontrada');
    if (user.tipo_usuario !== 'ADMIN' && String(r.id_usuario) !== String(user.id_usuario)) fail(403,'ACESSO_NEGADO','Reserva de outro usuario');
    // Pagamento pendente ou aprovado impede o cancelamento (sem estorno nesta versao).
    // Tentativas recusadas ou expiradas nao bloqueiam.
    if (r.status_codigo !== 'PENDENTE' || await reservations.blockingPayment(id,tx))
      fail(409,'CANCELAMENTO_INDISPONIVEL','Reserva com pagamento em andamento ou confirmada nao pode ser cancelada aqui');
    const status = await reservations.statusId('CANCELADA',tx);
    await tx.execute('UPDATE tb_reserva SET id_status_reserva = ? WHERE id_reserva = ?', [status,id]);
    await tx.execute(`INSERT INTO tb_reserva_status (id_reserva,id_status_reserva,id_usuario,observacao)
      VALUES (?,?,?,'Rascunho sem pagamento cancelado')`, [id,status,user.id_usuario]);
    // Passeio com guia: a contratação é encerrada junto e libera o dia do guia.
    await require('../repositories/tour.repository').cancelForReservation(id,tx);
    await tx.commit();
    return {id,status:'CANCELADA'};
  } catch(err) { await tx.rollback(); throw err; }
  finally { tx.release(); }
}
const {wrap}=require('../audit/mutation');
module.exports={list,get,detail,quote,cents,
  create:wrap(create,user=>({event:'RESERVA_RASCUNHO_CRIADO',actor:user,identify:value=>value.id_reserva,subjectId:user.id_usuario})),
  patch:wrap(patch,(user,id)=>({event:'RESERVA_ALTERADA',actor:user,beforeId:id})),
  cancelPendingDraft:wrap(cancelPendingDraft,(user,id)=>({event:'RESERVA_CANCELADA',actor:user,beforeId:id}))
};
