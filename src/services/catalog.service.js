'use strict';
const repository = require('../repositories/catalog.repository');
const professional = require('../repositories/professional.repository');
const access = require('../repositories/access.repository');
const { fail } = require('../utils/errors');
const MODELS = {
  hoteis: { table:'tb_hotel', pk:'id_hotel', type:'HOTEL' },
  quartos: { table:'tb_tipo_quarto', pk:'id_tipo_quarto', type:'QUARTO' },
  guias: { table:'tb_guia', pk:'id_guia', type:'GUIA' }
};
const admin = user => user?.tipo_usuario === 'ADMIN';
const isManager = user => user?.tipo_usuario === 'GESTOR_HOSPEDAGEM';
const normalize = (type, body) => {
  if (type === 'hoteis' && body.comodidades !== undefined) {
    return { ...body, comodidades: body.comodidades === null ? null : JSON.stringify(body.comodidades) };
  }
  return body;
};
const visible = (type, item) => type === 'hoteis' ? item.status === 'ATIVO'
  : type === 'quartos' ? item.status === 'DISPONIVEL'
  : item.status === 'ATIVO' && item.status_aprovacao === 'APROVADO';
function output(type, item, user) {
  if (!item) return item;
  // DTOs públicos explícitos, sem documentos/identidade do titular ou metadados privados.
  const keys = {
    hoteis:['id_hotel','nome','descricao','categoria','classificacao','comodidades','checkin_inicio','checkout_fim','status'],
    quartos:['id_tipo_quarto','id_hotel','nome','tipo','descricao','capacidade','quantidade_camas','tamanho_m2','valor_diaria','quantidade_disponivel','status'],
    guias:['id_guia','nome','descricao','especialidade','area_atuacao','servicos_oferecidos','valor_diaria','status','status_aprovacao']
  }[type];
  const safe=Object.fromEntries(keys.filter(key=>Object.hasOwn(item,key)).map(key=>[key,item[key]]));
  if (type==='hoteis') {
    const cidade=item.localizacao_cidade, uf=item.localizacao_uf;
    safe.localizacao=cidade&&uf?{bairro:item.localizacao_bairro||null,cidade,uf}:null;
  }
  // Contratação pelo HospedJá: só guia interno (com conta para aceitar) e com diária definida.
  if (type==='guias') safe.contratavel=item.tipo_guia==='INTERNO' && item.id_usuario!=null && Number(item.valor_diaria)>0;
  if (type!=='quartos') {
    if(item.publicar_email)safe.email=item.email;
    if(item.publicar_telefone)safe.telefone=item.telefone;
  }
  return safe;
}
async function parentIsActive(type,item) {
  if (type !== 'quartos') return true;
  const hotel = await repository.findHotel(item.id_hotel);
  return hotel?.status === 'ATIVO' && published(hotel);
}
const published = item => item.versao===undefined || item.estado_publicacao==='APROVADA' || (item.estado_publicacao===null && Boolean(item.publicado_legado));
async function list(type, user, pagination = {limit:100,offset:0}) {
  const result = await repository.publicList(type,pagination);
  return result.map(item => output(type,item,user));
}
async function get(type, id, user) {
  const cfg = MODELS[type];
  const item = await repository.find(type,id);
  if (!item) fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  if (await require('./restriction.service').blocked(type==='guias'?'GUIA':'HOTEL',type==='guias'?item.id_guia:item.id_hotel)) fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  if (!visible(type,item) || !published(item) || !await parentIsActive(type,item))
    fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  if(type==='guias' && item.tipo_guia==='INTERNO' && !await professional.activeGuide(item.id_usuario))
    fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  if(type==='hoteis')return output(type,{...item,...await professional.publicLocation(id)},user);
  return output(type,item,user);
}
async function owns(type, user, item) {
  if (!user) return false;
  if (type === 'guias') {
    if(user.tipo_usuario!=='GUIA' || String(item.id_usuario)!==String(user.id_usuario))return false;
    return item.versao===undefined || Boolean(await professional.ownGuide(user.id_usuario,undefined,true));
  }
  const hotelId = type === 'hoteis' ? item.id_hotel : item.id_hotel;
  return isManager(user) && (item.versao===undefined ? await access.managesHotel(user.id_usuario,hotelId) : await professional.managesHotel(user.id_usuario,hotelId,undefined,true));
}
async function assertCanEdit(type, user, item) {
  if (admin(user)) return;
  if (await owns(type,user,item)) return;
  fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
}
async function create(type, user, body) {
  if (type === 'hoteis' || type === 'guias') {
    if (!admin(user)) fail(403,'ACESSO_NEGADO','Cadastro exige administrador');
  } else if (!admin(user) && !(isManager(user) && await access.managesHotel(user.id_usuario,body.id_hotel))) {
    fail(403,'ACESSO_NEGADO','Gestor nao vinculado a hospedagem');
  }
  if (type === 'guias' && body.tipo_guia === 'INTERNO') {
    if (!body.id_usuario) fail(422,'USUARIO_OBRIGATORIO','Guia interno exige usuario vinculado');
    const linked = await repository.findUser(body.id_usuario);
    if (!linked || linked.tipo_usuario !== 'GUIA') fail(422,'PERFIL_INVALIDO','Usuario vinculado precisa ter perfil GUIA');
  }
  if (type === 'guias' && body.tipo_guia === 'EXTERNO' && body.id_usuario)
    fail(422,'PERFIL_INVALIDO','Guia externo nao possui acesso vinculado');
  const id = await repository.create(type,normalize(type,body));
  return repository.find(type,id);
}
async function patch(type,user,id,body) {
  const item = await repository.find(type,id);
  if (!item) fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  await assertCanEdit(type,user,item);
  if (type === 'guias' && !admin(user)) {
    const denied = ['status','status_aprovacao','documento_identidade'];
    if (denied.some(k=>Object.hasOwn(body,k))) fail(403,'CAMPO_PROTEGIDO','Campo reservado a administradores');
  }
  if (type === 'hoteis' && !admin(user) && (Object.hasOwn(body,'status') || Object.hasOwn(body,'id_rede')))
    fail(403,'CAMPO_PROTEGIDO','Status e rede reservados a administradores');
  if(type==='guias' && Object.hasOwn(body,'status_aprovacao')) fail(403,'CAMPO_PROTEGIDO','Use a decisao administrativa de aprovacao');
  const data={...body};delete data.versao_esperada;
  if (!Object.keys(data).length) fail(422,'DADOS_INVALIDOS','Envie ao menos um campo');
  if(item.versao!==undefined) {
    version(item,body.versao_esperada);
    const immediate=type==='quartos'?['valor_diaria','quantidade_disponivel','status']:type==='guias'?['valor_diaria','status']:['status'];
    const editorial=Object.keys(data).some(key=>!immediate.includes(key));
    if(editorial) {
      data.estado_publicacao='RASCUNHO';data.publicado_legado=0;
      if(type==='guias')data.status_aprovacao='PENDENTE';
    }
    if(!await professional.updateVersioned(type,id,normalize(type,data),body.versao_esperada))fail(409,'VERSAO_DESATUALIZADA','Registro alterado; atualize a tela');
    if(editorial && type==='quartos')await withdrawHotel(item.id_hotel);
  } else await repository.update(type,id,normalize(type,data));
  return repository.find(type,id);
}
function version(item,expected) {
  if(!Number.isInteger(expected) || expected<1)fail(422,'VERSAO_OBRIGATORIA','Informe a versao esperada');
  if(Number(item.versao)!==expected)fail(409,'VERSAO_DESATUALIZADA','Registro alterado; atualize a tela');
}
async function withdrawHotel(hotelId) {
  return require('../audit/transaction').run(async tx=>{
    const hotel=await professional.find('hoteis',hotelId,tx,true);
    if(!hotel)fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
    await professional.updateVersioned('hoteis',hotelId,{estado_publicacao:'RASCUNHO',publicado_legado:0},Number(hotel.versao),tx);
    await require('./domain-audit.service').record({event:'HOTEL_ALTERADO',entityId:hotelId,hotelId,
      safeChanges:{estado_publicacao:{before:hotel.estado_publicacao,after:'RASCUNHO'},versao:{before:Number(hotel.versao),after:Number(hotel.versao)+1}}},tx);
  });
}
async function deactivate(type,user,id,body={}) {
  const item = await repository.find(type,id);
  if (!item) fail(404,'NAO_ENCONTRADO','Registro nao encontrado');
  await assertCanEdit(type,user,item);
  if (type === 'hoteis' && !admin(user)) fail(403,'ACESSO_NEGADO','Desativacao de hospedagem exige administrador');
  const data={status:type==='quartos'?'INDISPONIVEL':'INATIVO'};
  if(item.versao!==undefined){version(item,body.versao_esperada);if(!await professional.updateVersioned(type,id,data,body.versao_esperada))fail(409,'VERSAO_DESATUALIZADA','Registro alterado; atualize a tela');}
  else await repository.update(type,id,data);
  return { id, status: type === 'quartos' ? 'INDISPONIVEL' : 'INATIVO' };
}
const {wrap}=require('../audit/mutation');
async function me(user) {
  const item=await professional.ownGuide(user.id_usuario);
  if(!item)fail(404,'NAO_ENCONTRADO','Ficha nao encontrada');
  const dados=Object.fromEntries(['nome','descricao','especialidade','area_atuacao','servicos_oferecidos'].map(key=>[key,item[key]??null]));
  dados.valor_diaria=item.valor_diaria==null?null:Number(item.valor_diaria).toFixed(2);
  dados.contatos={email:item.email??null,telefone:item.telefone??null,publicar_email:Boolean(item.publicar_email),publicar_telefone:Boolean(item.publicar_telefone)};
  const estado=item.estado_publicacao||(item.status_aprovacao==='APROVADO'?'APROVADA':item.status_aprovacao==='REPROVADO'?'REPROVADA':'ENVIADA');
  return {id_guia:String(item.id_guia),dados,status_aprovacao:item.status_aprovacao,estado,estado_publicacao:estado,
    motivo:item.motivo_reprovacao??null,motivo_reprovacao:item.motivo_reprovacao??null,versao:Number(item.versao||1),publicado:published(item)&&visible('guias',item),fotos:[]};
}
module.exports = { list,get,me,output,
  create:wrap(create,(type,user)=>({event:MODELS[type].type+'_CADASTRADO',actor:user,identify:value=>value[MODELS[type].pk]})),
  patch:wrap(patch,(type,user,id)=>({event:MODELS[type].type+'_ALTERADO',actor:user,beforeId:id,
    ...(type==='quartos'?{resolveBefore:async tx=>{
      // Ordem hotel -> quarto acompanha o fluxo de aprovação e reduz deadlocks.
      const room=await professional.find('quartos',id,tx);
      if(room)await professional.find('hoteis',room.id_hotel,tx,true);
      return id;
    }}:{})})),
  deactivate:wrap(deactivate,(type,user,id)=>({event:MODELS[type].type+'_DESATIVADO',actor:user,beforeId:id}))
};
