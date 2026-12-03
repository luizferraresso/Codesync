'use strict';
// L0: gera documentação versionada; não é importado pela aplicação.
const fs = require('node:fs');
const path = require('node:path');
const domains = {
  REDE: ['tb_log_rede_hotel','id_log_rede','tb_rede_hoteis','id_rede',false,['status'],['nome','descricao']],
  HOTEL: ['tb_log_hotel','id_log_hotel','tb_hotel','id_hotel',true,['status','categoria','classificacao'],['nome','descricao','comodidades','email','telefone','checkin_inicio','checkout_fim']],
  GESTOR: ['tb_log_admin_hotel','id_log_admin_hotel','tb_admin_hotel','id_admin_hotel',true,['ativo','id_hotel','id_usuario'],[]],
  QUARTO: ['tb_log_tipo_quarto','id_log_tipo_quarto','tb_tipo_quarto','id_tipo_quarto',true,['status','capacidade','quantidade_camas','tamanho_m2','valor_diaria','quantidade_disponivel','id_hotel'],['nome','tipo','descricao']],
  RESERVA: ['tb_log_reserva','id_log_reserva','tb_reserva','id_reserva',false,['id_status_reserva','checkin','checkout','quantidade_hospedes','valor_total','taxas'],['observacoes']],
  PAGAMENTO: ['tb_log_pagamento','id_log_pagamento','tb_pagamento','id_pagamento',false,['id_reserva','id_status_pagamento','valor','metodo','provedor'],[]],
  MENSAGEM: ['tb_log_mensagem','id_log_mensagem','tb_mensagem','id_mensagem',false,['id_atendimento','id_status_mensagem'],[]],
  PENALIDADE: ['tb_log_penalidade','id_log_penalidade','tb_penalidade','id_penalidade',false,['id_ocorrencia','tipo','status'],[]],
  GUIA: ['tb_log_guia','id_log_guia','tb_guia','id_guia',false,['status','status_aprovacao','tipo_guia','id_hotel','valor_diaria'],['nome','email','telefone','descricao','especialidade','area_atuacao','servicos_oferecidos','motivo_reprovacao']],
  USUARIO: ['tb_log_usuario','id_log_usuario','tb_usuario','id_usuario',false,['tipo_usuario','status'],['nome','email','telefone','data_nascimento']],
  SEGURANCA: ['tb_log_seguranca','id_log_seguranca','tb_usuario','id_usuario',false,[],[]],
  OCORRENCIA: ['tb_log_ocorrencia','id_log_ocorrencia','tb_ocorrencia','id_ocorrencia',false,['status','tipo_alvo','id_reserva','id_reserva_guia'],['descricao','analise']],
  ATENDIMENTO: ['tb_log_atendimento','id_log_atendimento','tb_atendimento','id_atendimento',false,['status','id_usuario','id_operador'],[]]
};
const newDomains = ['GUIA','USUARIO','SEGURANCA','OCORRENCIA','ATENDIMENTO'];
const events = [];
function event(name, domain, producer, operation, phase = 'CURRENT', legacyAliases = []) {
  events.push({ event:name, domain, producer, operation, phase, legacyAliases,
    table:domains[domain][0], fieldsPolicy:domain, retention:'PRESERVE_NO_AUTOMATIC_PURGE',
    transaction:domain === 'SEGURANCA' ? 'INDEPENDENT_DURABLE_SECURITY_TRANSACTION' : 'BUSINESS_AND_AUDIT_SAME_TRANSACTION',
    readPolicy:domains[domain][4] ? 'ADMIN_OR_OWN_HOTEL_MANAGER' : 'ADMIN_ONLY',
    reasonPolicy:'SERVER_CONTROLLED_REASON_ONLY' });
}
event('USUARIO_CADASTRADO','USUARIO','src/services/auth.service.js#register','INSERT','CURRENT',['CADASTRO','USUARIOS_POST']);
event('USUARIO_PERFIL_ALTERADO','USUARIO','src/services/user.service.js#updateOwn','UPDATE','CURRENT',['USUARIOS_PATCH']);
event('USUARIO_STATUS_ALTERADO','USUARIO','src/services/user.service.js#adminSetStatus','UPDATE','CURRENT',['USUARIOS_PATCH']);
event('AUTENTICACAO','SEGURANCA','src/services/auth.service.js#authenticate','AUTH','CURRENT',['AUTENTICACAO']);
event('ALTERACAO_SENHA','SEGURANCA','src/services/auth.service.js#changePassword','UPDATE','CURRENT',['ALTERACAO_SENHA']);
event('REQUISICAO_RECUSADA','SEGURANCA','src/middlewares/audit.js','HTTP','CURRENT',['*_POST','*_PUT','*_PATCH','*_DELETE']);
event('ACESSO_NEGADO','SEGURANCA','src/middlewares/auth.js','AUTH','FUTURE');
event('SESSAO_REVOGADA','SEGURANCA','src/middlewares/auth.js','AUTH','FUTURE');
for (const [domain, resource] of [['HOTEL','hoteis'],['QUARTO','quartos'],['GUIA','guias']]) {
  for (const [suffix,method,operation] of [['CADASTRADO','create','INSERT'],['ALTERADO','patch','UPDATE'],['DESATIVADO','deactivate','UPDATE']]) {
    event(domain+'_'+suffix,domain,'src/services/catalog.service.js#'+method,operation,'CURRENT',[resource.toUpperCase()+'_'+({create:'POST',patch:'PATCH',deactivate:'DELETE'}[method])]);
  }
}
event('GUIA_APROVACAO','GUIA','src/services/guide-approval.service.js#approve','UPDATE','CURRENT',['GUIA_APROVACAO']);
event('GUIA_REPROVACAO','GUIA','src/services/guide-approval.service.js#reject','UPDATE','CURRENT',['GUIA_REPROVACAO']);
event('VINCULO_GESTOR','GESTOR','src/services/manager.service.js#attach','INSERT','CURRENT',['VINCULO_GESTOR']);
event('DESVINCULO_GESTOR','GESTOR','src/services/manager.service.js#detach','UPDATE','CURRENT',['DESVINCULO_GESTOR']);
event('RESERVA_RASCUNHO_CRIADO','RESERVA','src/services/reservation.service.js#create','INSERT','CURRENT',['RESERVAS_POST']);
event('RESERVA_ALTERADA','RESERVA','src/services/reservation.service.js#patch','UPDATE','CURRENT',['RESERVAS_PATCH']);
event('RESERVA_CANCELADA','RESERVA','src/services/reservation.service.js#cancelPendingDraft','UPDATE','CURRENT',['RESERVAS_DELETE']);
event('PAGAMENTO_PRELIMINAR_CRIADO','PAGAMENTO','src/services/payment.service.js#createInternal','INSERT','CURRENT',['PAGAMENTOS_POST']);
event('OCORRENCIA_CRIADA','OCORRENCIA','src/services/occurrence.service.js#create','INSERT','CURRENT',['OCORRENCIAS_POST']);
event('OCORRENCIA_ANALISADA','OCORRENCIA','src/services/occurrence.service.js#review','UPDATE','CURRENT',['OCORRENCIAS_PATCH']);
for (const domain of ['REDE','ATENDIMENTO','MENSAGEM','PENALIDADE']) {
  for (const [suffix,op] of [['CRIADO','INSERT'],['ALTERADO','UPDATE'],['ENCERRADO','UPDATE']]) event(domain+'_'+suffix,domain,'FUTURE_SERVICE_NOT_IMPLEMENTED',op,'FUTURE');
}
event('RESERVA_CONFIRMADA','RESERVA','src/services/checkout.service.js#paymentStatus','UPDATE','CURRENT');
event('PAGAMENTO_STATUS_ATUALIZADO','PAGAMENTO','src/services/checkout.service.js#paymentStatus','UPDATE','CURRENT');
event('PAGAMENTO_CHECKOUT_INICIADO','PAGAMENTO','src/services/checkout.service.js#startCheckout','INSERT','CURRENT');
event('PAGAMENTO_ESTORNO','PAGAMENTO','FUTURE_PAYMENT_SERVICE','UPDATE','FUTURE');

const routes = [];
function route(method, url, producer, eventNames, legacyAction, entityIdRule) {
  routes.push({ method,url,producer,successEvents:eventNames,legacyAction,entityIdRule,
    failureEvent:url.endsWith('/auth/login')?'AUTENTICACAO':'REQUISICAO_RECUSADA' });
}
route('POST','/api/v1/auth/register','auth.service.register',['USUARIO_CADASTRADO'],'CADASTRO','ID retornado por INSERT; autor pode ser o próprio usuário recém-criado');
route('POST','/api/v1/auth/register/guide','auth.service.registerGuide',['USUARIO_CADASTRADO','GUIA_CADASTRADO'],'CADASTRO','Dois eventos, UUIDs distintos, mesmo operation_id; usar os IDs de usuário e guia da transação');
route('POST','/api/v1/auth/login','auth.service.authenticate',['AUTENTICACAO'],'AUTENTICACAO','Sujeito interno identificado pelo servidor; nulo se não encontrado');
route('PATCH','/api/v1/auth/password','auth.service.changePassword',['ALTERACAO_SENHA'],'ALTERACAO_SENHA','Sujeito = usuário autenticado, sem dados da credencial');
route('PATCH','/api/v1/usuarios/me','user.service.updateOwn',['USUARIO_PERFIL_ALTERADO'],'USUARIOS_PATCH','Usuário autenticado; nunca interpretar me como ID');
route('POST','/api/v1/usuarios','auth.service.registerStaff',['USUARIO_CADASTRADO'],'USUARIOS_POST','ID do novo usuário; autor ADMIN distinto do sujeito');
route('PATCH','/api/v1/usuarios/:id/status','user.service.adminSetStatus',['USUARIO_STATUS_ALTERADO'],'USUARIOS_PATCH','ID validado e linha bloqueada; autor ADMIN');
for(const [resource,domain] of [['hoteis','HOTEL'],['quartos','QUARTO'],['guias','GUIA']]) {
  for(const [method,suffix,fn]of [['POST','CADASTRADO','create'],['PATCH','ALTERADO','patch'],['DELETE','DESATIVADO','deactivate']])
    route(method,'/api/v1/'+resource+(method==='POST'?'':'/:id'),'catalog.service.'+fn,[domain+'_'+suffix],resource.toUpperCase()+'_'+method,'ID do registro criado/consultado; DELETE significa desativação lógica');
}
route('POST','/api/v1/hoteis/:id/gestores','manager.service.attach',['VINCULO_GESTOR'],'VINCULO_GESTOR','ID do vínculo id_admin_hotel retornado/consultado após upsert, não ID do hotel');
route('DELETE','/api/v1/hoteis/:id/gestores/:usuarioId','manager.service.detach',['DESVINCULO_GESTOR'],'DESVINCULO_GESTOR','Capturar id_admin_hotel antes da alteração');
route('PATCH','/api/v1/admin/guias/:id/aprovar','guide-approval.service.approve',['GUIA_APROVACAO'],'GUIA_APROVACAO','ID do guia validado e bloqueado');
route('PATCH','/api/v1/admin/guias/:id/reprovar','guide-approval.service.reject',['GUIA_REPROVACAO'],'GUIA_REPROVACAO','ID do guia; motivo de auditoria controlado pelo servidor, não o texto livre enviado');
for(const [method,eventName,fn]of [['POST','RESERVA_RASCUNHO_CRIADO','create'],['PATCH','RESERVA_ALTERADA','patch'],['DELETE','RESERVA_CANCELADA','cancelPendingDraft']])
  route(method,'/api/v1/reservas'+(method==='POST'?'':'/:id'),'reservation.service.'+fn,[eventName],'RESERVAS_'+method,'ID da reserva, separado do histórico de status');
route('POST','/api/v1/reservas/:id/checkout','checkout.service.startCheckout',['PAGAMENTO_CHECKOUT_INICIADO'],'RESERVAS_POST','ID do pagamento local criado; a referência externa é opaca e o ID da transação externa nunca entra no log');
route('POST','/api/v1/pagamentos','payment.service.createInternal',['PAGAMENTO_PRELIMINAR_CRIADO'],'PAGAMENTOS_POST','ID do pagamento preliminar; não representa captura externa');
route('POST','/api/v1/ocorrencias','occurrence.service.create',['OCORRENCIA_CRIADA'],'OCORRENCIAS_POST','ID da ocorrência, sem conteúdo do relato');
route('PATCH','/api/v1/ocorrencias/:id/analise','occurrence.service.review',['OCORRENCIA_ANALISADA'],'OCORRENCIAS_PATCH','ID da ocorrência, sem texto da análise');

const catalog = {
  catalogVersion:1, stage:'L0', applicationIntegrationEnabled:false,
  baseCommit:'d2c9212428be934cf35825d47102a1f772e707fe',
  retentionPolicies:{ PRESERVE_NO_AUTOMATIC_PURGE:{ automaticPurge:false,description:'Preservar eventos e legado até procedimento de retenção/expurgo autorizado pelo responsável; esta entrega não executa expurgo.' } },
  fieldsPolicy:{
    common:['event_id','request_id','operation_id','evento','resultado','origem','actor_id','actor_profile','subject_id','entidade_id_original','ocorrido_em','registrado_em','legacy_source','legacy_id_log'],
    forbidden:['cpf','cnpj','documento_identidade','senha','atual','nova','senha_hash','hash','jwt','token','authorization','cookie','conteudo','mensagem','texto','transacao_externa_id'],
    metadata:['method','route_template','http_status','reason_code'],
    unknownFields:'REJECT_OR_OMIT_NO_SERIALIZATION',
    textValues:'Free text never enters before/after or reason; only an allowed field name and changed=true marker',
    requestIdentifiers:'UUIDs generated/validated by server; never copy an arbitrary incoming header into logs'
  },
  domains:Object.fromEntries(Object.entries(domains).map(([name,[table,pk,entityTable,entityPk,managerRead,valueFields,changedOnlyFields]])=>[name,{table,pk,entityTable,entityPk,existsInCurrentSchema:!newDomains.includes(name),managerRead,scopeRule:managerRead?'CURRENT_ACTIVE_HOTEL_ASSIGNMENT_SERVER_SIDE':'ADMIN_ONLY',valueFields,changedOnlyFields}])),
  events,routes,
  additionalProducers:[
    {producer:'src/services/auth.service.js#registerGuide',events:['USUARIO_CADASTRADO','GUIA_CADASTRADO'],currentlyAudited:'Only one legacy CADASTRO after HTTP response'},
    {producer:'src/cli/bootstrap-admin.js',events:['USUARIO_CADASTRADO'],currentlyAudited:false,requiredIntegration:'L2, actor system/operator, no credential values'},
    {producer:'Direct SQL/imports',events:[],currentlyAudited:false,requiredIntegration:'No claim of automatic auditing; inventory privileged triggers before choosing any DB mechanism'}
  ],
  fallback:{unknownHttpAttempt:{domain:'SEGURANCA',event:'REQUISICAO_RECUSADA',result:'FALHA',entityId:null},unknownLegacy:{table:'tb_log',mode:'PRESERVE_READ_ONLY_AFTER_CUTOVER',inventBeforeAfter:false}},
  operationalOnly:['server_started','startup_failed','request_failed','audit_database_failed'],
  legacySafety:{neverDrop:true,neverReconstructFromCurrentEntity:true,freeTextReasons:'Controlled reason dictionary only; otherwise keep original only in restricted legacy archive',unknownResourceActions:'Do not turn arbitrary legacy action/entity strings into SQL identifiers'}
};
// Evolução vigente: metadados históricos de L0 permanecem datados, sem perder o contrato novo.
catalog.domains.RESERVA.valueFields.push('requer_revisao');
catalog.domains.OCORRENCIA.valueFields.push('versao');
catalog.domains.PENALIDADE.valueFields.push('id_decisao','versao','data_fim_suspensao');
catalog.domains.PENALIDADE.changedOnlyFields.push('descricao','motivo_revogacao');
catalog.domains.PAGAMENTO.eventFields=['id_estorno','decisao_estorno','execucao_estorno'];
for(const e of catalog.events){if(e.event==='PAGAMENTO_ESTORNO'){e.phase='CURRENT';e.producer='src/services/refund.service.js';}if(e.event==='PENALIDADE_CRIADO'){e.phase='CURRENT';e.producer='src/services/penalty.service.js#apply';}if(e.event==='PENALIDADE_ENCERRADO'){e.phase='CURRENT';e.producer='src/services/penalty.service.js#revoke';}}
const folder=path.resolve(__dirname,'../docs/auditoria');fs.mkdirSync(folder,{recursive:true});
fs.writeFileSync(path.join(folder,'catalogo-eventos.v1.json'),JSON.stringify(catalog,null,2)+'\n');
let md='# Catálogo de eventos por domínio — v1\n\nGerado de `scripts/build-audit-catalog.js`. Etapa L0; aplicação ainda não integrada.\n\n';
md+='## Destinos, campos, leitura e retenção\n\nValores enumerados/números/datas autorizados exigirão validação de tipo na L2. Campos livres são apenas marcadores de alteração, sem valores. A política de retenção de todos os domínios é preservar sem expurgo automático.\n\n';
md+='| Domínio | Tabela canônica | Schema atual | Valores permitidos | Apenas marcador de alteração | Leitura |\n| --- | --- | --- | --- | --- | --- |\n';
for(const [name,d]of Object.entries(catalog.domains))md+=`| ${name} | ${d.table} | ${d.existsInCurrentSchema?'Existente':'Criar na L1'} | ${d.valueFields.join(', ')||'Nenhum'} | ${d.changedOnlyFields.join(', ')||'Nenhum'} | ${d.managerRead?'ADMIN; gestor somente hotel com vínculo ativo':'ADMIN'} |\n`;
md+='\n## Eventos atuais e futuros\n\nPolítica de sucesso de negócio: mesma conexão/transação. Segurança/falhas: transação independente da operação revertida. Motivos sempre controlados pelo servidor; correlação com UUID validado. Cada evento tem um destino; cadastro de guia gera dois eventos distintos correlacionados.\n\n';
md+='| Evento | Situação do produtor | Produtor | Domínio / destino | Operação | Política transacional |\n| --- | --- | --- | --- | --- | --- |\n';
for(const e of events)md+=`| ${e.event} | ${e.phase==='CURRENT'?'Fluxo atual; nome canônico proposto':'Futuro; fluxo ainda não implementado'} | ${e.producer} | ${e.domain} / ${e.table} | ${e.operation} | ${e.transaction} |\n`;
md+='\n## Todas as rotas mutantes atuais\n\nTodas hoje chegam a `tb_log` via middleware depois da resposta; o catálogo abaixo é a substituição proposta, não uma alegação de gravação setorial atual. Falhas/negações têm destino SEGURANCA, sem depender de existir entidade.\n\n';
md+='| Método e rota | Produtor | Ação legada | Eventos canônicos de sucesso | Regra do identificador |\n| --- | --- | --- | --- | --- |\n';
for(const r of routes)md+=`| ${r.method} ${r.url} | ${r.producer} | ${r.legacyAction} | ${r.successEvents.join(', ')} | ${r.entityIdRule} |\n`;
md+='\n## Legado e log operacional\n\n- `tb_log` permanece preservada: domínio desconhecido, vínculo irrecuperável e antes/depois ausente não serão inventados. Escrita dupla é apenas transição L3; após cutover, somente leitura.\n- Eventos de autenticação/falha sem ID são válidos; não associar por semelhança a outro registro.\n- `server_started`, `startup_failed`, `request_failed` e `audit_database_failed` permanecem operacionais em Winston, sanitizados, sem recursão para a própria auditoria.\n- Ações desconhecidas de HTTP passam à categoria fixa REQUISICAO_RECUSADA. Strings arbitrárias de legado não se tornam domínios, tabelas ou eventos novos.\n- A leitura de gestor fica restrita a HOTEL, QUARTO e GESTOR com vínculo ativo conferido no servidor; nenhum acesso a logs de segurança/usuário, guias independentes ou de outro hotel.\n';
fs.writeFileSync(path.join(folder,'CATALOGO_EVENTOS_V1.md'),md);
console.log(JSON.stringify({version:1,domains:Object.keys(domains).length,events:events.length,mutatingRoutes:routes.length}));
