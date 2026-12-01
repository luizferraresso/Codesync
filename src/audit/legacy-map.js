'use strict';
const catalog=require('./catalog.json');
const audit=require('../services/domain-audit.service');
const reasons=Object.values(require('../utils/audit-reason').codes);
const profiles=['ADMIN','CLIENTE','GUIA','GESTOR_HOSPEDAGEM','OPERADOR_SAC'];
const origins=['API','WORKER','WEBHOOK','OPERADOR','MIGRACAO'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Cada tupla corresponde a um produtor legado documentado. Não consultar a entidade
// atual para inventar vínculo de hotel, estado, diff, autor ou motivo histórico.
const routes=new Map([
 ['AUTH|AUTENTICACAO|POST','AUTENTICACAO'],['AUTH|ALTERACAO_SENHA|PATCH','ALTERACAO_SENHA'],['AUTH|CADASTRO|POST','USUARIO_CADASTRADO'],
 ['USUARIOS|USUARIOS_POST|POST','USUARIO_CADASTRADO'],['USUARIOS|USUARIOS_PATCH|PATCH','USUARIO_STATUS_ALTERADO'],
 ['HOTEIS|HOTEIS_POST|POST','HOTEL_CADASTRADO'],['HOTEIS|HOTEIS_PATCH|PATCH','HOTEL_ALTERADO'],['HOTEIS|HOTEIS_DELETE|DELETE','HOTEL_DESATIVADO'],
 ['QUARTOS|QUARTOS_POST|POST','QUARTO_CADASTRADO'],['QUARTOS|QUARTOS_PATCH|PATCH','QUARTO_ALTERADO'],['QUARTOS|QUARTOS_DELETE|DELETE','QUARTO_DESATIVADO'],
 ['GUIAS|GUIAS_POST|POST','GUIA_CADASTRADO'],['GUIAS|GUIAS_PATCH|PATCH','GUIA_ALTERADO'],['GUIAS|GUIAS_DELETE|DELETE','GUIA_DESATIVADO'],
 ['GUIA|GUIA_APROVACAO|PATCH','GUIA_APROVACAO'],['GUIA|GUIA_REPROVACAO|PATCH','GUIA_REPROVACAO'],
 ['HOTEIS|VINCULO_GESTOR|POST','VINCULO_GESTOR'],['HOTEIS|DESVINCULO_GESTOR|DELETE','DESVINCULO_GESTOR'],
 ['RESERVAS|RESERVAS_POST|POST','RESERVA_RASCUNHO_CRIADO'],['RESERVAS|RESERVAS_PATCH|PATCH','RESERVA_ALTERADA'],['RESERVAS|RESERVAS_DELETE|DELETE','RESERVA_CANCELADA'],
 ['PAGAMENTOS|PAGAMENTOS_POST|POST','PAGAMENTO_PRELIMINAR_CRIADO'],
 ['OCORRENCIAS|OCORRENCIAS_POST|POST','OCORRENCIA_CRIADA'],['OCORRENCIAS|OCORRENCIAS_PATCH|PATCH','OCORRENCIA_ANALISADA']
]);
function classify(row) {
  const skip=reason=>({reason});
  if(!uuid.test(row.event_id) || !['SUCESSO','FALHA','NEGADO'].includes(row.resultado))return skip('INVALID_ID_OR_RESULT');
  const canonical=catalog.events.find(spec=>spec.event===row.evento && spec.event===row.acao && spec.domain===row.entidade && spec.operation===row.operacao);
  let spec=canonical;
  if(!spec) {
    const name=routes.get([row.entidade,row.acao,row.operacao].join('|'));
    if(!name)return skip('UNKNOWN_PRODUCER');
    if(row.resultado!=='SUCESSO')spec=catalog.events.find(event=>event.event===(name==='AUTENTICACAO'?'AUTENTICACAO':'REQUISICAO_RECUSADA'));
    else {
      if(['VINCULO_GESTOR','DESVINCULO_GESTOR'].includes(name))return skip('LEGACY_BINDING_ID_UNRECOVERABLE');
      spec=catalog.events.find(event=>event.event===name);
    }
  }
  try {
    const actorId=audit.id(row.actor_id_original ?? row.id_usuario);
    const entityId=audit.id(canonical?row.entidade_id_original:
      spec.domain==='SEGURANCA'?(spec.event==='ALTERACAO_SENHA'?actorId:null):(row.entidade_id_original ?? row.id_registro));
    if(spec.domain!=='SEGURANCA' && !entityId)return skip('ENTITY_ID_UNRECOVERABLE');
    // Timestamp e IDs de correlação ausentes não recebem valores atuais/fictícios.
    const timestamp=row.ocorrido_em || row.data_hora;
    if(typeof timestamp!=='string')return skip('TIMESTAMP_UNRECOVERABLE');
    audit.utcTimestamp(timestamp.replace(' ','T')+'Z');
    let safeChanges=null;
    if(canonical && row.diff!==null) safeChanges=audit.sanitizeChanges(spec.domain,typeof row.diff==='string'?JSON.parse(row.diff):row.diff);
    return {canonical:Boolean(canonical),event:{eventId:row.event_id.toLowerCase(),domain:spec.domain,event:spec.event,operation:spec.operation,
      entityId,actorId,actorProfile:profiles.includes(canonical?row.actor_profile:row.perfil)?(canonical?row.actor_profile:row.perfil):null,
      subjectId:canonical?audit.id(row.subject_id_original):null,
      hotelId:canonical?audit.id(row.hotel_id_original):(spec.domain==='HOTEL'?entityId:null),
      result:row.resultado,reason:canonical&&reasons.includes(row.motivo)?row.motivo:null,
      origin:canonical&&origins.includes(row.origem)?row.origem:'MIGRACAO',
      requestId:uuid.test(row.request_id)?row.request_id.toLowerCase():null,
      operationId:uuid.test(row.operation_id)?row.operation_id.toLowerCase():null,
      occurredAt:timestamp,safeChanges,metadata:canonical?{reason_code:'DUAL_COPY'}:{reason_code:'LEGACY_IMPORTED'},legacyId:audit.id(row.id_log)}};
  }catch{return skip('INVALID_HISTORICAL_FACT');}
}
module.exports={classify,routes:[...routes.keys()]};
