# Catálogo de eventos por domínio — v1

Gerado de `scripts/build-audit-catalog.js`. Etapa L0; aplicação ainda não integrada.

## Destinos, campos, leitura e retenção

Valores enumerados/números/datas autorizados exigirão validação de tipo na L2. Campos livres são apenas marcadores de alteração, sem valores. A política de retenção de todos os domínios é preservar sem expurgo automático.

| Domínio | Tabela canônica | Schema atual | Valores permitidos | Apenas marcador de alteração | Leitura |
| --- | --- | --- | --- | --- | --- |
| REDE | tb_log_rede_hotel | Existente | status | nome, descricao | ADMIN |
| HOTEL | tb_log_hotel | Existente | status, categoria, classificacao | nome, descricao, comodidades, email, telefone, checkin_inicio, checkout_fim | ADMIN; gestor somente hotel com vínculo ativo |
| GESTOR | tb_log_admin_hotel | Existente | ativo, id_hotel, id_usuario | Nenhum | ADMIN; gestor somente hotel com vínculo ativo |
| QUARTO | tb_log_tipo_quarto | Existente | status, capacidade, quantidade_camas, tamanho_m2, valor_diaria, quantidade_disponivel, id_hotel | nome, tipo, descricao | ADMIN; gestor somente hotel com vínculo ativo |
| RESERVA | tb_log_reserva | Existente | id_status_reserva, checkin, checkout, quantidade_hospedes, valor_total, taxas | observacoes | ADMIN |
| PAGAMENTO | tb_log_pagamento | Existente | id_reserva, id_status_pagamento, valor, metodo, provedor | Nenhum | ADMIN |
| MENSAGEM | tb_log_mensagem | Existente | id_atendimento, id_status_mensagem | Nenhum | ADMIN |
| PENALIDADE | tb_log_penalidade | Existente | id_ocorrencia, tipo, status | Nenhum | ADMIN |
| GUIA | tb_log_guia | Criar na L1 | status, status_aprovacao, tipo_guia, id_hotel, valor_diaria | nome, email, telefone, descricao, especialidade, area_atuacao, servicos_oferecidos, motivo_reprovacao | ADMIN |
| USUARIO | tb_log_usuario | Criar na L1 | tipo_usuario, status | nome, email, telefone, data_nascimento | ADMIN |
| SEGURANCA | tb_log_seguranca | Criar na L1 | Nenhum | Nenhum | ADMIN |
| OCORRENCIA | tb_log_ocorrencia | Criar na L1 | status, tipo_alvo, id_reserva, id_reserva_guia | descricao, analise | ADMIN |
| ATENDIMENTO | tb_log_atendimento | Criar na L1 | status, id_usuario, id_operador | Nenhum | ADMIN |

## Eventos atuais e futuros

Política de sucesso de negócio: mesma conexão/transação. Segurança/falhas: transação independente da operação revertida. Motivos sempre controlados pelo servidor; correlação com UUID validado. Cada evento tem um destino; cadastro de guia gera dois eventos distintos correlacionados.

| Evento | Situação do produtor | Produtor | Domínio / destino | Operação | Política transacional |
| --- | --- | --- | --- | --- | --- |
| USUARIO_CADASTRADO | Fluxo atual; nome canônico proposto | src/services/auth.service.js#register | USUARIO / tb_log_usuario | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| USUARIO_PERFIL_ALTERADO | Fluxo atual; nome canônico proposto | src/services/user.service.js#updateOwn | USUARIO / tb_log_usuario | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| USUARIO_STATUS_ALTERADO | Fluxo atual; nome canônico proposto | src/services/user.service.js#adminSetStatus | USUARIO / tb_log_usuario | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| AUTENTICACAO | Fluxo atual; nome canônico proposto | src/services/auth.service.js#authenticate | SEGURANCA / tb_log_seguranca | AUTH | INDEPENDENT_DURABLE_SECURITY_TRANSACTION |
| ALTERACAO_SENHA | Fluxo atual; nome canônico proposto | src/services/auth.service.js#changePassword | SEGURANCA / tb_log_seguranca | UPDATE | INDEPENDENT_DURABLE_SECURITY_TRANSACTION |
| REQUISICAO_RECUSADA | Fluxo atual; nome canônico proposto | src/middlewares/audit.js | SEGURANCA / tb_log_seguranca | HTTP | INDEPENDENT_DURABLE_SECURITY_TRANSACTION |
| ACESSO_NEGADO | Futuro; fluxo ainda não implementado | src/middlewares/auth.js | SEGURANCA / tb_log_seguranca | AUTH | INDEPENDENT_DURABLE_SECURITY_TRANSACTION |
| SESSAO_REVOGADA | Futuro; fluxo ainda não implementado | src/middlewares/auth.js | SEGURANCA / tb_log_seguranca | AUTH | INDEPENDENT_DURABLE_SECURITY_TRANSACTION |
| HOTEL_CADASTRADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#create | HOTEL / tb_log_hotel | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| HOTEL_ALTERADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#patch | HOTEL / tb_log_hotel | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| HOTEL_DESATIVADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#deactivate | HOTEL / tb_log_hotel | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| QUARTO_CADASTRADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#create | QUARTO / tb_log_tipo_quarto | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| QUARTO_ALTERADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#patch | QUARTO / tb_log_tipo_quarto | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| QUARTO_DESATIVADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#deactivate | QUARTO / tb_log_tipo_quarto | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| GUIA_CADASTRADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#create | GUIA / tb_log_guia | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| GUIA_ALTERADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#patch | GUIA / tb_log_guia | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| GUIA_DESATIVADO | Fluxo atual; nome canônico proposto | src/services/catalog.service.js#deactivate | GUIA / tb_log_guia | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| GUIA_APROVACAO | Fluxo atual; nome canônico proposto | src/services/guide-approval.service.js#approve | GUIA / tb_log_guia | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| GUIA_REPROVACAO | Fluxo atual; nome canônico proposto | src/services/guide-approval.service.js#reject | GUIA / tb_log_guia | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| VINCULO_GESTOR | Fluxo atual; nome canônico proposto | src/services/manager.service.js#attach | GESTOR / tb_log_admin_hotel | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| DESVINCULO_GESTOR | Fluxo atual; nome canônico proposto | src/services/manager.service.js#detach | GESTOR / tb_log_admin_hotel | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| RESERVA_RASCUNHO_CRIADO | Fluxo atual; nome canônico proposto | src/services/reservation.service.js#create | RESERVA / tb_log_reserva | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| RESERVA_ALTERADA | Fluxo atual; nome canônico proposto | src/services/reservation.service.js#patch | RESERVA / tb_log_reserva | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| RESERVA_CANCELADA | Fluxo atual; nome canônico proposto | src/services/reservation.service.js#cancelPendingDraft | RESERVA / tb_log_reserva | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PAGAMENTO_PRELIMINAR_CRIADO | Fluxo atual; nome canônico proposto | src/services/payment.service.js#createInternal | PAGAMENTO / tb_log_pagamento | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| OCORRENCIA_CRIADA | Fluxo atual; nome canônico proposto | src/services/occurrence.service.js#create | OCORRENCIA / tb_log_ocorrencia | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| OCORRENCIA_ANALISADA | Fluxo atual; nome canônico proposto | src/services/occurrence.service.js#review | OCORRENCIA / tb_log_ocorrencia | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| REDE_CRIADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | REDE / tb_log_rede_hotel | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| REDE_ALTERADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | REDE / tb_log_rede_hotel | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| REDE_ENCERRADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | REDE / tb_log_rede_hotel | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| ATENDIMENTO_CRIADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | ATENDIMENTO / tb_log_atendimento | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| ATENDIMENTO_ALTERADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | ATENDIMENTO / tb_log_atendimento | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| ATENDIMENTO_ENCERRADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | ATENDIMENTO / tb_log_atendimento | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| MENSAGEM_CRIADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | MENSAGEM / tb_log_mensagem | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| MENSAGEM_ALTERADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | MENSAGEM / tb_log_mensagem | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| MENSAGEM_ENCERRADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | MENSAGEM / tb_log_mensagem | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PENALIDADE_CRIADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | PENALIDADE / tb_log_penalidade | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PENALIDADE_ALTERADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | PENALIDADE / tb_log_penalidade | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PENALIDADE_ENCERRADO | Futuro; fluxo ainda não implementado | FUTURE_SERVICE_NOT_IMPLEMENTED | PENALIDADE / tb_log_penalidade | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| RESERVA_CONFIRMADA | Fluxo atual; nome canônico proposto | src/services/checkout.service.js#paymentStatus | RESERVA / tb_log_reserva | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PAGAMENTO_STATUS_ATUALIZADO | Fluxo atual; nome canônico proposto | src/services/checkout.service.js#paymentStatus | PAGAMENTO / tb_log_pagamento | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PAGAMENTO_CHECKOUT_INICIADO | Fluxo atual; nome canônico proposto | src/services/checkout.service.js#startCheckout | PAGAMENTO / tb_log_pagamento | INSERT | BUSINESS_AND_AUDIT_SAME_TRANSACTION |
| PAGAMENTO_ESTORNO | Futuro; fluxo ainda não implementado | FUTURE_PAYMENT_SERVICE | PAGAMENTO / tb_log_pagamento | UPDATE | BUSINESS_AND_AUDIT_SAME_TRANSACTION |

## Todas as rotas mutantes atuais

Todas hoje chegam a `tb_log` via middleware depois da resposta; o catálogo abaixo é a substituição proposta, não uma alegação de gravação setorial atual. Falhas/negações têm destino SEGURANCA, sem depender de existir entidade.

| Método e rota | Produtor | Ação legada | Eventos canônicos de sucesso | Regra do identificador |
| --- | --- | --- | --- | --- |
| POST /api/v1/auth/register | auth.service.register | CADASTRO | USUARIO_CADASTRADO | ID retornado por INSERT; autor pode ser o próprio usuário recém-criado |
| POST /api/v1/auth/register/guide | auth.service.registerGuide | CADASTRO | USUARIO_CADASTRADO, GUIA_CADASTRADO | Dois eventos, UUIDs distintos, mesmo operation_id; usar os IDs de usuário e guia da transação |
| POST /api/v1/auth/login | auth.service.authenticate | AUTENTICACAO | AUTENTICACAO | Sujeito interno identificado pelo servidor; nulo se não encontrado |
| PATCH /api/v1/auth/password | auth.service.changePassword | ALTERACAO_SENHA | ALTERACAO_SENHA | Sujeito = usuário autenticado, sem dados da credencial |
| PATCH /api/v1/usuarios/me | user.service.updateOwn | USUARIOS_PATCH | USUARIO_PERFIL_ALTERADO | Usuário autenticado; nunca interpretar me como ID |
| POST /api/v1/usuarios | auth.service.registerStaff | USUARIOS_POST | USUARIO_CADASTRADO | ID do novo usuário; autor ADMIN distinto do sujeito |
| PATCH /api/v1/usuarios/:id/status | user.service.adminSetStatus | USUARIOS_PATCH | USUARIO_STATUS_ALTERADO | ID validado e linha bloqueada; autor ADMIN |
| POST /api/v1/hoteis | catalog.service.create | HOTEIS_POST | HOTEL_CADASTRADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| PATCH /api/v1/hoteis/:id | catalog.service.patch | HOTEIS_PATCH | HOTEL_ALTERADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| DELETE /api/v1/hoteis/:id | catalog.service.deactivate | HOTEIS_DELETE | HOTEL_DESATIVADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| POST /api/v1/quartos | catalog.service.create | QUARTOS_POST | QUARTO_CADASTRADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| PATCH /api/v1/quartos/:id | catalog.service.patch | QUARTOS_PATCH | QUARTO_ALTERADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| DELETE /api/v1/quartos/:id | catalog.service.deactivate | QUARTOS_DELETE | QUARTO_DESATIVADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| POST /api/v1/guias | catalog.service.create | GUIAS_POST | GUIA_CADASTRADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| PATCH /api/v1/guias/:id | catalog.service.patch | GUIAS_PATCH | GUIA_ALTERADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| DELETE /api/v1/guias/:id | catalog.service.deactivate | GUIAS_DELETE | GUIA_DESATIVADO | ID do registro criado/consultado; DELETE significa desativação lógica |
| POST /api/v1/hoteis/:id/gestores | manager.service.attach | VINCULO_GESTOR | VINCULO_GESTOR | ID do vínculo id_admin_hotel retornado/consultado após upsert, não ID do hotel |
| DELETE /api/v1/hoteis/:id/gestores/:usuarioId | manager.service.detach | DESVINCULO_GESTOR | DESVINCULO_GESTOR | Capturar id_admin_hotel antes da alteração |
| PATCH /api/v1/admin/guias/:id/aprovar | guide-approval.service.approve | GUIA_APROVACAO | GUIA_APROVACAO | ID do guia validado e bloqueado |
| PATCH /api/v1/admin/guias/:id/reprovar | guide-approval.service.reject | GUIA_REPROVACAO | GUIA_REPROVACAO | ID do guia; motivo de auditoria controlado pelo servidor, não o texto livre enviado |
| POST /api/v1/reservas | reservation.service.create | RESERVAS_POST | RESERVA_RASCUNHO_CRIADO | ID da reserva, separado do histórico de status |
| PATCH /api/v1/reservas/:id | reservation.service.patch | RESERVAS_PATCH | RESERVA_ALTERADA | ID da reserva, separado do histórico de status |
| DELETE /api/v1/reservas/:id | reservation.service.cancelPendingDraft | RESERVAS_DELETE | RESERVA_CANCELADA | ID da reserva, separado do histórico de status |
| POST /api/v1/reservas/:id/checkout | checkout.service.startCheckout | RESERVAS_POST | PAGAMENTO_CHECKOUT_INICIADO | ID do pagamento local criado; a referência externa é opaca e o ID da transação externa nunca entra no log |
| POST /api/v1/pagamentos | payment.service.createInternal | PAGAMENTOS_POST | PAGAMENTO_PRELIMINAR_CRIADO | ID do pagamento preliminar; não representa captura externa |
| POST /api/v1/ocorrencias | occurrence.service.create | OCORRENCIAS_POST | OCORRENCIA_CRIADA | ID da ocorrência, sem conteúdo do relato |
| PATCH /api/v1/ocorrencias/:id/analise | occurrence.service.review | OCORRENCIAS_PATCH | OCORRENCIA_ANALISADA | ID da ocorrência, sem texto da análise |

## Legado e log operacional

- `tb_log` permanece preservada: domínio desconhecido, vínculo irrecuperável e antes/depois ausente não serão inventados. Escrita dupla é apenas transição L3; após cutover, somente leitura.
- Eventos de autenticação/falha sem ID são válidos; não associar por semelhança a outro registro.
- `server_started`, `startup_failed`, `request_failed` e `audit_database_failed` permanecem operacionais em Winston, sanitizados, sem recursão para a própria auditoria.
- Ações desconhecidas de HTTP passam à categoria fixa REQUISICAO_RECUSADA. Strings arbitrárias de legado não se tornam domínios, tabelas ou eventos novos.
- A leitura de gestor fica restrita a HOTEL, QUARTO e GESTOR com vínculo ativo conferido no servidor; nenhum acesso a logs de segurança/usuário, guias independentes ou de outro hotel.
