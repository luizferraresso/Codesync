'use strict';
const repository = require('../repositories/manager.repository');
const {fail} = require('../utils/errors');
const users = require('../repositories/user.repository');
const sql = require('../repositories/sql.repository');
async function attach(hotelId, userId, cnpj) {
  if (cnpj != null) {
    const parsed = require('../validators/schemas').cnpj.safeParse(cnpj);
    if (!parsed.success) fail(422,'CNPJ_INVALIDO','CNPJ invalido');
    cnpj = parsed.data;
  }
  const hotel = await sql.findById('tb_hotel','id_hotel',hotelId);
  if (!hotel) fail(404,'NAO_ENCONTRADO','Hospedagem nao encontrada');
  const user = await users.byId(userId);
  if (!user || user.tipo_usuario !== 'GESTOR_HOSPEDAGEM' || user.status !== 'ATIVO')
    fail(422,'GESTOR_INVALIDO','Usuario informado nao e gestor ativo');
  await repository.attach(hotelId,userId,cnpj);
  return {id_hotel:hotelId,id_usuario:userId,ativo:true};
}
async function detach(hotelId,userId) {
  if (!await repository.detach(hotelId,userId)) fail(404,'VINCULO_NAO_ENCONTRADO','Vinculo ativo nao encontrado');
  return {id_hotel:hotelId,id_usuario:userId,ativo:false};
}
const {wrap}=require('../audit/mutation');
const identify=(hotelId,userId)=>async(_value,tx)=>{
  return repository.identify(hotelId,userId,tx);
};
const descriptor=(event)=>(hotelId,userId)=>({event,subjectId:userId,
  resolveBefore:tx=>identify(hotelId,userId)(null,tx),identify:identify(hotelId,userId)});
module.exports={attach:wrap(attach,descriptor('VINCULO_GESTOR')),detach:wrap(detach,descriptor('DESVINCULO_GESTOR'))};
