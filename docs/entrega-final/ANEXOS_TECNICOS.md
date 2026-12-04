## Anexo A Catálogo completo da API

Os 133 itens abaixo foram extraídos do OpenAPI da base de referência. Resumos são identificadores de contrato, e não dispensa de conferir os controles de papel, vínculo, publicação e estado descritos nos capítulos. Fotos usam rotas geradas por domínio; endpoints administrativos que não possuem tela continuam identificados.

### Administração

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/admin/logs/legacy` | Arquivo completo de registros legados, somente leitura |
| GET | `/api/v1/admin/logs/legacy/{id}` | Detalhe sanitizado de um registro original do arquivo |
| GET | `/api/v1/admin/logs` | Consulta unificada de auditoria por domínio |
| GET | `/api/v1/admin/logs/{domain}/{eventId}` | Detalhe sanitizado e correlação de evento |
| GET | `/api/v1/admin/guias/pendentes` | Lista guias aguardando aprovação [ADMIN] |
| GET | `/api/v1/admin/guias/{id}` | Consulta cadastro de guia [ADMIN] |
| PATCH | `/api/v1/admin/guias/{id}/aprovar` | Aprova cadastro de guia [ADMIN] |
| PATCH | `/api/v1/admin/guias/{id}/reprovar` | Reprova cadastro de guia [ADMIN] |
| GET | `/api/v1/admin/cadastros` | Fila de cadastros de hospedagens e guias [ADMIN] |
| GET | `/api/v1/admin/cadastros/{domain}/{recordId}` | Detalhe do cadastro para análise [ADMIN] |
| PATCH | `/api/v1/admin/cadastros/{domain}/{recordId}` | Correção administrativa do cadastro [ADMIN] |
| POST | `/api/v1/admin/cadastros/{domain}/{recordId}/decisao` | Aprova ou reprova o cadastro [ADMIN] |
| GET | `/api/v1/reservas/{id}/estorno` | Consultar pedido de estorno |
| POST | `/api/v1/reservas/{id}/estorno` | Solicitar análise de estorno total |
| GET | `/api/v1/admin/estornos` | Fila de estornos |
| GET | `/api/v1/admin/estornos/{id}` | Histórico e detalhe de estorno |
| POST | `/api/v1/admin/estornos/{id}/decisao` | Autorizar ou recusar estorno |
| POST | `/api/v1/admin/estornos/{id}/executar` | Executar ou retomar estorno |
| POST | `/api/v1/admin/estornos/{id}/conciliar` | Conciliar sem enviar novo refund |
| POST | `/api/v1/ocorrencias/{id}/penalidades` | Aplicar penalidade humana explícita |
| POST | `/api/v1/admin/penalidades/{id}/revogar` | Revogar sem apagar histórico |
| GET | `/api/v1/admin/penalidades` | Listar penalidades |
| GET | `/api/v1/penalidades/me` | Consultar minha situação disciplinar |

### Saúde

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/health` | Health check da API e SELECT 1 no banco |
| GET | `/openapi.json` | Especificação OpenAPI |

### Autenticação

| Método | Caminho | Finalidade |
| --- | --- | --- |
| POST | `/api/v1/auth/register` | Cadastro público de cliente com bcrypt |
| POST | `/api/v1/auth/register/guide` | Autocadastro de guia sujeito à aprovação administrativa |
| POST | `/api/v1/auth/login` | Confere e-mail e senha e envia o código de acesso ao e-mail da conta |
| POST | `/api/v1/auth/verify-2fa` | Confere o código de seis dígitos e emite o JWT |
| PATCH | `/api/v1/auth/password` | Altera senha autenticada |
| POST | `/api/v1/auth/forgot-password` | Solicita recuperação de senha por e-mail |
| POST | `/api/v1/auth/reset-password` | Redefine a senha com o token recebido por e-mail |

### Usuários

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/usuarios/me` | Perfil autenticado |
| PATCH | `/api/v1/usuarios/me` | Atualiza perfil próprio |
| GET | `/api/v1/usuarios` | Lista usuários [ADMIN] |
| POST | `/api/v1/usuarios` | Cria membro da equipe [ADMIN] |
| GET | `/api/v1/usuarios/{id}` | Consulta usuário [ADMIN] |
| PATCH | `/api/v1/usuarios/{id}/status` | Altera status de usuário [ADMIN] |

### Hospedagens

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/hoteis` | Lista pública de registros ativos |
| POST | `/api/v1/hoteis` | Cria registro [controle de acesso] |
| GET | `/api/v1/hoteis/cidades` | Lista cidades com hospedagens contratáveis para os filtros |
| GET | `/api/v1/hoteis/destinos` | Sugere cidades e bairros com oferta elegível |
| GET | `/api/v1/pesquisas` | Lista as 5 buscas recentes da própria conta |
| POST | `/api/v1/pesquisas` | Registra busca estruturada na própria conta |
| DELETE | `/api/v1/pesquisas` | Limpa todo o histórico da própria conta |
| GET | `/api/v1/hoteis/{id}` | Consulta registro |
| PATCH | `/api/v1/hoteis/{id}` | Atualiza campos permitidos [controle de acesso] |
| DELETE | `/api/v1/hoteis/{id}` | Desativa logicamente registro [controle de acesso] |
| POST | `/api/v1/hoteis/{id}/gestores` | Vincula gestor [ADMIN] |
| DELETE | `/api/v1/hoteis/{id}/gestores/{usuarioId}` | Desvincula gestor [ADMIN] |

### Quartos

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/quartos` | Lista pública de registros ativos |
| POST | `/api/v1/quartos` | Cria registro [controle de acesso] |
| GET | `/api/v1/quartos/{id}` | Consulta registro |
| PATCH | `/api/v1/quartos/{id}` | Atualiza campos permitidos [controle de acesso] |
| DELETE | `/api/v1/quartos/{id}` | Desativa logicamente registro [controle de acesso] |

### Guias

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/guias` | Lista pública de registros ativos |
| POST | `/api/v1/guias` | Cria registro [controle de acesso] |
| GET | `/api/v1/guias/{id}` | Consulta registro |
| PATCH | `/api/v1/guias/{id}` | Atualiza campos permitidos [controle de acesso] |
| DELETE | `/api/v1/guias/{id}` | Desativa logicamente registro [controle de acesso] |

### Reservas

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/reservas` | Lista reservas autorizadas |
| POST | `/api/v1/reservas` | Cria reserva PENDENTE preliminar |
| GET | `/api/v1/reservas/{id}` | Consulta reserva autorizada |
| PATCH | `/api/v1/reservas/{id}` | Edita observações somente em PENDENTE |
| DELETE | `/api/v1/reservas/{id}` | Cancela reserva PENDENTE sem pagamento pendente ou aprovado |

### Pagamentos

| Método | Caminho | Finalidade |
| --- | --- | --- |
| POST | `/api/v1/reservas/{id}/checkout` | Inicia o pagamento da reserva no Checkout Pro do Mercado Pago (modo de teste) [titular] |
| GET | `/api/v1/reservas/{id}/pagamento` | Estado do pagamento da reserva, conferido no Mercado Pago [titular ou ADMIN] |
| GET | `/api/v1/pagamentos/retorno` | Retorno do Checkout Pro |
| GET | `/api/v1/pagamentos/configuracao` | Informa se o pagamento online está ligado |
| GET | `/api/v1/pagamentos` | Lista pagamentos autorizados |
| POST | `/api/v1/pagamentos` | Registra pagamento PENDENTE preliminar [ADMIN] |
| GET | `/api/v1/pagamentos/{id}` | Consulta pagamento autorizado |

### Ocorrências

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/ocorrencias` | Lista ocorrências autorizadas |
| POST | `/api/v1/ocorrencias` | Registra ocorrência para análise humana |
| GET | `/api/v1/ocorrencias/{id}` | Consulta ocorrência |
| PATCH | `/api/v1/ocorrencias/{id}/analise` | Analisa ocorrência [ADMIN humano] |

### Favoritos

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/favoritos` | Lista as hospedagens favoritas da conta autenticada |
| PUT | `/api/v1/favoritos/{hotelId}` | Favorita uma hospedagem publicada (idempotente) |
| DELETE | `/api/v1/favoritos/{hotelId}` | Remove uma hospedagem dos favoritos (idempotente) |

### Atendimento (SAC)

| Método | Caminho | Finalidade |
| --- | --- | --- |
| POST | `/api/v1/chatbot/mensagem` | Envia uma mensagem ao chatbot do SAC |
| GET | `/api/v1/chatbot/atendimentos/{id}/historico` | Historico de uma conversa da propria conta |
| GET | `/api/v1/chatbot/hoteis` | Hospedagens publicadas usadas como contexto do SAC |

### Áreas profissionais

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/solicitacoes-hospedagem` | Lista as próprias solicitações de hospedagem |
| POST | `/api/v1/solicitacoes-hospedagem` | Cria solicitação de nova hospedagem (rascunho) |
| GET | `/api/v1/solicitacoes-hospedagem/{applicationId}` | Consulta a própria solicitação |
| PATCH | `/api/v1/solicitacoes-hospedagem/{applicationId}` | Edita a solicitação |
| POST | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos` | Adiciona tipo de quarto à solicitação |
| PATCH | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos/{roomId}` | Edita tipo de quarto da solicitação |
| POST | `/api/v1/solicitacoes-hospedagem/{applicationId}/enviar` | Envia a solicitação para aprovação |
| GET | `/api/v1/minhas-hospedagens` | Lista hospedagens com vínculo ativo [GESTOR_HOSPEDAGEM] |
| GET | `/api/v1/minhas-hospedagens/{hotelId}` | Consulta hospedagem própria |
| GET | `/api/v1/minhas-hospedagens/{hotelId}/reservas` | Reservas do hotel (somente leitura) |
| PATCH | `/api/v1/minhas-hospedagens/{hotelId}/dados` | Edita dados ou endereço da hospedagem |
| GET | `/api/v1/minhas-hospedagens/{hotelId}/quartos` | Lista quartos da hospedagem própria |
| POST | `/api/v1/minhas-hospedagens/{hotelId}/quartos` | Adiciona tipo de quarto |
| PATCH | `/api/v1/minhas-hospedagens/{hotelId}/quartos/{roomId}` | Edita tipo de quarto |
| POST | `/api/v1/minhas-hospedagens/{hotelId}/enviar` | Envia a hospedagem para aprovação |
| GET | `/api/v1/guias/me` | Consulta a própria ficha de guia [GUIA] |
| PATCH | `/api/v1/guias/me` | Edita a própria ficha de guia [GUIA] |
| POST | `/api/v1/guias/me/enviar` | Envia a ficha de guia para aprovação [GUIA] |

### Passeios com guia

| Método | Caminho | Finalidade |
| --- | --- | --- |
| POST | `/api/v1/passeios` | Solicita um passeio com um guia [usuário autenticado] |
| GET | `/api/v1/guias/me/contratacoes` | Lista as contratações do próprio guia [GUIA] |
| POST | `/api/v1/guias/me/contratacoes/{id}/aceitar` | Aceita uma solicitação de passeio [GUIA dono] |
| POST | `/api/v1/guias/me/contratacoes/{id}/recusar` | Recusa uma solicitação de passeio [GUIA dono] |
| POST | `/api/v1/guias/me/contratacoes/{id}/liberar` | Libera a data de um passeio aceito [GUIA dono] |

### Fotos

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/api/v1/guias/me/fotos` | Lista fotos da própria ficha de guia |
| POST | `/api/v1/guias/me/fotos` | Envia foto da própria ficha de guia |
| PATCH | `/api/v1/guias/me/fotos/{photoId}` | Altera legenda, capa ou ordem da própria ficha de guia |
| DELETE | `/api/v1/guias/me/fotos/{photoId}` | Remove foto da própria ficha de guia |
| GET | `/api/v1/admin/guias/{guideId}/fotos` | Lista fotos de guia [ADMIN] |
| POST | `/api/v1/admin/guias/{guideId}/fotos` | Envia foto de guia [ADMIN] |
| PATCH | `/api/v1/admin/guias/{guideId}/fotos/{photoId}` | Altera legenda, capa ou ordem de guia [ADMIN] |
| DELETE | `/api/v1/admin/guias/{guideId}/fotos/{photoId}` | Remove foto de guia [ADMIN] |
| GET | `/api/v1/minhas-hospedagens/{hotelId}/fotos` | Lista fotos da hospedagem |
| POST | `/api/v1/minhas-hospedagens/{hotelId}/fotos` | Envia foto da hospedagem |
| PATCH | `/api/v1/minhas-hospedagens/{hotelId}/fotos/{photoId}` | Altera legenda, capa ou ordem da hospedagem |
| DELETE | `/api/v1/minhas-hospedagens/{hotelId}/fotos/{photoId}` | Remove foto da hospedagem |
| GET | `/api/v1/minhas-hospedagens/{hotelId}/quartos/{roomId}/fotos` | Lista fotos do quarto |
| POST | `/api/v1/minhas-hospedagens/{hotelId}/quartos/{roomId}/fotos` | Envia foto do quarto |
| PATCH | `/api/v1/minhas-hospedagens/{hotelId}/quartos/{roomId}/fotos/{photoId}` | Altera legenda, capa ou ordem do quarto |
| DELETE | `/api/v1/minhas-hospedagens/{hotelId}/quartos/{roomId}/fotos/{photoId}` | Remove foto do quarto |
| GET | `/api/v1/solicitacoes-hospedagem/{applicationId}/fotos` | Lista fotos da hospedagem em solicitação |
| POST | `/api/v1/solicitacoes-hospedagem/{applicationId}/fotos` | Envia foto da hospedagem em solicitação |
| PATCH | `/api/v1/solicitacoes-hospedagem/{applicationId}/fotos/{photoId}` | Altera legenda, capa ou ordem da hospedagem em solicitação |
| DELETE | `/api/v1/solicitacoes-hospedagem/{applicationId}/fotos/{photoId}` | Remove foto da hospedagem em solicitação |
| GET | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos/{roomId}/fotos` | Lista fotos do quarto em solicitação |
| POST | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos/{roomId}/fotos` | Envia foto do quarto em solicitação |
| PATCH | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos/{roomId}/fotos/{photoId}` | Altera legenda, capa ou ordem do quarto em solicitação |
| DELETE | `/api/v1/solicitacoes-hospedagem/{applicationId}/quartos/{roomId}/fotos/{photoId}` | Remove foto do quarto em solicitação |
| GET | `/api/v1/hoteis/{hotelId}/fotos` | Fotos publicadas |
| GET | `/api/v1/quartos/{roomId}/fotos` | Fotos publicadas |
| GET | `/api/v1/guias/{guideId}/fotos` | Fotos publicadas |
| GET | `/api/v1/media/{domain}/{photoId}` | Arquivo da foto (WebP) |

Acesso operacional: `/api-docs/` publica o Swagger e `/openapi.json` entrega o contrato. CORS, autenticação e autorização não são eliminados pela documentação interativa. O GET de saúde consulta o banco; não fornece monitoramento completo de infraestrutura.

## Anexo B Persistência e dicionário de tabelas

O inventário inclui 53 tabelas do schema-base e cinco adicionais da migração 005. Campos acrescentados por essa migração também aparecem nos registros correspondentes. Tipos, índices, CHECKs, defaults e SQL completos permanecem no schema/módulos e no inventário estruturado; a lista abaixo cobre todas as tabelas e seus campos identificados.

### tb_usuario

Contas, papel, estado, credenciais e versão de sessão.

**Campos:** `id_usuario`, `nome`, `email`, `senha_hash`, `token_version`, `cpf`, `telefone`, `data_nascimento`, `tipo_usuario`, `status`, `data_cadastro`, `atualizado_em`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_endereco_usuario

Endereço pessoal modelado; sem edição completa na interface atual.

**Campos:** `id_endereco_usuario`, `id_usuario`, `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `pais`, `principal`, `data_cadastro`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_rede_hoteis

Rede de referência do hotel; sem painel completo de gestão de redes.

**Campos:** `id_rede`, `nome`, `descricao`, `logo_url`, `status`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_hotel

Apresentação, contatos, horários, estado e publicação da hospedagem.

**Campos:** `id_hotel`, `id_rede`, `nome`, `descricao`, `comodidades`, `categoria`, `classificacao`, `telefone`, `email`, `checkin_inicio`, `checkout_fim`, `status`, `criado_em`, `atualizado_em`, `versao`, `estado_publicacao`, `publicado_legado`, `motivo_reprovacao`, `data_decisao`, `admin_decisao_id`, `publicar_email`, `publicar_telefone`.

**Vínculos declarados na criação:** `id_rede` → `tb_rede_hoteis.id_rede`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_endereco

Endereço comercial do hotel, com divulgação condicionada ao fluxo.

**Campos:** `id_endereco`, `id_hotel`, `rua`, `numero`, `complemento`, `bairro`, `cidade`, `estado`, `cep`, `pais`, `latitude`, `longitude`.

**Vínculos declarados na criação:** `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_admin_hotel

Vínculo ativo entre conta gestora e hospedagem; não significa ADMIN global.

**Campos:** `id_admin_hotel`, `id_usuario`, `id_hotel`, `cnpj`, `ativo`, `data_ativacao`, `data_desativacao`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_imagem_hospedagem

Metadados, capa e armazenamento das fotos da hospedagem.

**Campos:** `id_imagem`, `id_hotel`, `url`, `descricao`, `principal`, `ordem`, `storage_key`, `mime_type`, `bytes`, `largura`, `altura`, `excluida_em`, `criado_por`.

**Vínculos declarados na criação:** `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_tipo_quarto

Tipos de quarto, capacidade, diária, estoque e publicação.

**Campos:** `id_tipo_quarto`, `id_hotel`, `nome`, `tipo`, `descricao`, `capacidade`, `quantidade_camas`, `tamanho_m2`, `valor_diaria`, `quantidade_disponivel`, `status`, `versao`, `estado_publicacao`, `publicado_legado`, `motivo_reprovacao`, `data_decisao`, `admin_decisao_id`.

**Vínculos declarados na criação:** `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_foto_tipo_quarto

Fotos de cada tipo de quarto.

**Campos:** `id_foto`, `id_tipo_quarto`, `url`, `legenda`, `principal`, `ordem`, `data_upload`, `storage_key`, `mime_type`, `bytes`, `largura`, `altura`, `excluida_em`, `criado_por`.

**Vínculos declarados na criação:** `id_tipo_quarto` → `tb_tipo_quarto.id_tipo_quarto`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_midia_hospedagem

Mídias genéricas modeladas; sem editor de vídeo/mídia geral na entrega.

**Campos:** `id_midia`, `id_hotel`, `id_tipo_quarto`, `url_youtube`, `titulo`, `descricao`, `criado_em`.

**Vínculos declarados na criação:** `id_hotel` → `tb_hotel.id_hotel`; `id_tipo_quarto` → `tb_tipo_quarto.id_tipo_quarto`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_favorito

Hospedagens salvas por conta.

**Campos:** `id_usuario`, `id_hotel`, `data_adicao`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_pesquisa

Histórico estruturado de pesquisas recentes da conta.

**Campos:** `id_pesquisa`, `id_usuario`, `destino`, `checkin`, `checkout`, `hospedes`, `data_pesquisa`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_filtro_pesquisa

Modelo genérico de filtros; sem construtor de filtros persistidos na interface.

**Campos:** `id_filtro`, `id_pesquisa`, `regiao`, `preco_minimo`, `preco_maximo`, `avaliacao_minima`, `comodidades`, `ordenar_por`, `ordem`.

**Vínculos declarados na criação:** `id_pesquisa` → `tb_pesquisa.id_pesquisa`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_guia

Ficha interna/externa, vínculo, apresentação, diária e aprovação.

**Campos:** `id_guia`, `id_usuario`, `id_hotel`, `nome`, `documento_identidade`, `email`, `telefone`, `tipo_guia`, `descricao`, `especialidade`, `area_atuacao`, `servicos_oferecidos`, `valor_diaria`, `status_aprovacao`, `motivo_reprovacao`, `status`, `criado_em`, `versao`, `estado_publicacao`, `publicado_legado`, `data_decisao`, `admin_decisao_id`, `publicar_email`, `publicar_telefone`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_status_reserva

Catálogo de situações de reserva.

**Campos:** `id_status_reserva`, `codigo`, `descricao`, `ativo`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_status_pagamento

Catálogo de situações financeiras.

**Campos:** `id_status_pagamento`, `codigo`, `descricao`, `ativo`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_status_mensagem

Situações de mensagem para o fluxo de atendimento.

**Campos:** `id_status_mensagem`, `codigo`, `descricao`, `ativo`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_reserva

Contratação/rascunho, titular, datas, total e situação.

**Campos:** `id_reserva`, `requer_revisao`, `id_usuario`, `id_status_reserva`, `codigo_confirmacao`, `data_reserva`, `checkin`, `checkout`, `quantidade_hospedes`, `valor_total`, `taxas`, `observacoes`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_status_reserva` → `tb_status_reserva.id_status_reserva`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_item_reserva

Tipos de quarto e quantidade/diária congelada da reserva.

**Campos:** `id_item_reserva`, `id_reserva`, `id_tipo_quarto`, `quantidade`, `valor_diaria`, `valor_total`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_tipo_quarto` → `tb_tipo_quarto.id_tipo_quarto`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_reserva_hospede

Ocupantes individualizados modelados; sem cadastro completo de cada hóspede na interface.

**Campos:** `id_reserva_hospede`, `id_reserva`, `nome`, `documento`, `data_nascimento`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_reserva_status

Histórico de transições da reserva.

**Campos:** `id_reserva_status`, `id_reserva`, `id_status_reserva`, `id_usuario`, `observacao`, `data_hora`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_status_reserva` → `tb_status_reserva.id_status_reserva`; `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_pagamento

Tentativas, referência de provedor e situação financeira.

**Campos:** `id_pagamento`, `id_reserva`, `id_status_pagamento`, `provedor`, `valor`, `metodo`, `transacao_externa_id`, `data_pagamento`, `criado_em`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_status_pagamento` → `tb_status_pagamento.id_status_pagamento`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_pagamento_status

Histórico de transições do pagamento.

**Campos:** `id_pagamento_status`, `id_pagamento`, `id_status_pagamento`, `id_usuario`, `observacao`, `data_hora`.

**Vínculos declarados na criação:** `id_pagamento` → `tb_pagamento.id_pagamento`; `id_status_pagamento` → `tb_status_pagamento.id_status_pagamento`; `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_reserva_guia

Contratação de guia associada à reserva independente do passeio.

**Campos:** `id_reserva_guia`, `id_reserva`, `id_guia`, `data_servico`, `horario_inicio`, `horario_fim`, `valor`, `status`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_guia` → `tb_guia.id_guia`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_avaliacao_guia

Modelo de avaliação; sem envio/consulta de avaliação pelo fluxo final.

**Campos:** `id_avaliacao`, `id_reserva_guia`, `nota`, `comentario`, `data_avaliacao`.

**Vínculos declarados na criação:** `id_reserva_guia` → `tb_reserva_guia.id_reserva_guia`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_avaliacao_hospedagem

Modelo de avaliação; não equivale à classificação informada do hotel.

**Campos:** `id_avaliacao`, `id_reserva`, `id_usuario`, `nota`, `titulo`, `comentario`, `data_avaliacao`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_atendimento

Conversas do SAC autenticado.

**Campos:** `id_atendimento`, `id_usuario`, `id_operador`, `id_reserva`, `tipo`, `assunto`, `status`, `data_inicio`, `data_fim`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_operador` → `tb_usuario.id_usuario`; `id_reserva` → `tb_reserva.id_reserva`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_mensagem

Conteúdo e origem das mensagens do cliente e do bot.

**Campos:** `id_mensagem`, `id_atendimento`, `id_status_mensagem`, `remetente`, `id_usuario_remetente`, `conteudo`, `origem`, `data_hora`.

**Vínculos declarados na criação:** `id_atendimento` → `tb_atendimento.id_atendimento`; `id_status_mensagem` → `tb_status_mensagem.id_status_mensagem`; `id_usuario_remetente` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_atendimento_historico

Histórico de atendimento modelado; sem painel de operador humano.

**Campos:** `id_historico`, `id_atendimento`, `id_usuario_ator`, `status_anterior`, `status_novo`, `observacao`, `data_hora`.

**Vínculos declarados na criação:** `id_atendimento` → `tb_atendimento.id_atendimento`; `id_usuario_ator` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_ocorrencia

Relatos, alvos, vínculos e estado de análise.

**Campos:** `id_ocorrencia`, `versao`, `id_usuario`, `id_reserva_guia`, `id_reserva`, `tipo_alvo`, `id_usuario_alvo`, `id_hotel_alvo`, `id_guia_alvo`, `tipo_ocorrencia`, `descricao`, `analise`, `id_usuario_analista`, `data_analise`, `data_ocorrencia`, `status`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_reserva_guia` → `tb_reserva_guia.id_reserva_guia`; `id_reserva` → `tb_reserva.id_reserva`; `id_usuario_alvo` → `tb_usuario.id_usuario`; `id_hotel_alvo` → `tb_hotel.id_hotel`; `id_guia_alvo` → `tb_guia.id_guia`; `id_usuario_analista` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_usuario_mfa_email

Desafio, HMAC de código e tentativas do MFA.

**Campos:** `id_usuario`, `challenge_hash`, `code_mac`, `challenge_expires`, `challenge_version`, `attempts`, `attempt_until`, `last_sent`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_workflow_control

Barreira de concorrência para decisões/restrições.

**Campos:** `id`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_ocorrencia_analise

Decisões humanas versionadas, sem apagar o histórico.

**Campos:** `id_analise`, `id_ocorrencia`, `versao`, `id_analista`, `status`, `analise`, `criado_em`.

**Vínculos declarados na criação:** `id_ocorrencia` → `tb_ocorrencia.id_ocorrencia`; `id_analista` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_penalidade

Advertência, suspensão/bloqueio, vigência e revogação.

**Campos:** `id_penalidade`, `id_decisao`, `versao`, `revogada_em`, `revogada_por`, `motivo_revogacao`, `id_ocorrencia`, `id_usuario_penalizador`, `tipo`, `descricao`, `data_aplicacao`, `data_fim_suspensao`, `status`.

**Vínculos declarados na criação:** `id_decisao` → `tb_ocorrencia_analise.id_analise`; `id_ocorrencia` → `tb_ocorrencia.id_ocorrencia`; `id_usuario_penalizador` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_estorno

Pedido, autorização, intenção, chave de provedor e execução de estorno.

**Campos:** `id_estorno`, `id_reserva`, `id_pagamento`, `id_solicitante`, `id_admin`, `motivo`, `motivo_decisao`, `versao`, `valor_centavos`, `moeda`, `transacao_externa_id`, `recebedor_id`, `live_mode`, `chave_provedor`, `refund_externo_id`, `decisao`, `execucao`, `erro_codigo`, `tentativa`, `lease_ate`, `criado_em`, `atualizado_em`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_pagamento` → `tb_pagamento.id_pagamento`; `id_solicitante` → `tb_usuario.id_usuario`; `id_admin` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_estorno_historico

Transições auditáveis de decisão/execução do estorno.

**Campos:** `id`, `id_estorno`, `id_ator`, `decisao`, `execucao`, `criado_em`.

**Vínculos declarados na criação:** `id_estorno` → `tb_estorno.id_estorno`; `id_ator` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log

Arquivo legado preservado, somente leitura à aplicação.

**Campos:** `id_log`, `id_usuario`, `perfil`, `acao`, `operacao`, `entidade`, `id_registro`, `resultado`, `origem`, `motivo`, `detalhes`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_rede_hotel

Eventos do domínio REDE; dados sanitizados e correlação.

**Campos:** `id_log_rede`, `id_rede`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_rede` → `tb_rede_hoteis.id_rede`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_hotel

Eventos do domínio HOTEL; dados sanitizados e correlação.

**Campos:** `id_log_hotel`, `id_hotel`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_hotel` → `tb_hotel.id_hotel`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_admin_hotel

Eventos do domínio GESTOR; dados sanitizados e correlação.

**Campos:** `id_log_admin_hotel`, `id_admin_hotel`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_admin_hotel` → `tb_admin_hotel.id_admin_hotel`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_tipo_quarto

Eventos do domínio QUARTO; dados sanitizados e correlação.

**Campos:** `id_log_tipo_quarto`, `id_tipo_quarto`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_tipo_quarto` → `tb_tipo_quarto.id_tipo_quarto`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_reserva

Eventos do domínio RESERVA; dados sanitizados e correlação.

**Campos:** `id_log_reserva`, `id_reserva`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_reserva` → `tb_reserva.id_reserva`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_pagamento

Eventos do domínio PAGAMENTO; dados sanitizados e correlação.

**Campos:** `id_log_pagamento`, `id_pagamento`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_pagamento` → `tb_pagamento.id_pagamento`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_mensagem

Eventos do domínio MENSAGEM; dados sanitizados e correlação.

**Campos:** `id_log_mensagem`, `id_mensagem`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_mensagem` → `tb_mensagem.id_mensagem`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_penalidade

Eventos do domínio PENALIDADE; dados sanitizados e correlação.

**Campos:** `id_log_penalidade`, `id_penalidade`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_penalidade` → `tb_penalidade.id_penalidade`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_guia

Eventos do domínio GUIA; dados sanitizados e correlação.

**Campos:** `id_log_guia`, `id_guia`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_guia` → `tb_guia.id_guia`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_usuario

Eventos do domínio USUARIO; dados sanitizados e correlação.

**Campos:** `id_log_usuario`, `id_usuario_alvo`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_usuario_alvo` → `tb_usuario.id_usuario`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_seguranca

Eventos do domínio SEGURANCA; dados sanitizados e correlação.

**Campos:** `id_log_seguranca`, `id_usuario_alvo`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_usuario_alvo` → `tb_usuario.id_usuario`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_ocorrencia

Eventos do domínio OCORRENCIA; dados sanitizados e correlação.

**Campos:** `id_log_ocorrencia`, `id_ocorrencia`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_ocorrencia` → `tb_ocorrencia.id_ocorrencia`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_log_atendimento

Eventos do domínio ATENDIMENTO; dados sanitizados e correlação.

**Campos:** `id_log_atendimento`, `id_atendimento`, `id_usuario`, `acao`, `campo_alterado`, `valor_anterior`, `valor_novo`, `ip`, `data_hora`, `event_id`, `request_id`, `operation_id`, `evento`, `resultado`, `motivo`, `origem`, `actor_id`, `actor_id_original`, `actor_profile`, `subject_id`, `subject_id_original`, `entidade_id_original`, `hotel_id_original`, `ocorrido_em`, `registrado_em`, `legacy_source`, `legacy_id_log`, `metadados`, `diff`.

**Vínculos declarados na criação:** `id_atendimento` → `tb_atendimento.id_atendimento`; `id_usuario` → `tb_usuario.id_usuario`; `actor_id` → `tb_usuario.id_usuario`; `subject_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_audit_control

Estado/versão de ativação do modelo de auditoria.

**Campos:** `id`, `schema_version`, `write_mode`, `cutover_utc`, `cutover_max_id`, `legacy_readonly`, `atualizado_em`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_audit_backfill_checkpoint

Retomada da migração/reconciliação de eventos legados.

**Campos:** `name`, `high_watermark`, `last_id`, `status`, `iniciado_em`, `atualizado_em`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_audit_backfill_result

Resultado de mapeamento de legado, sem inventar fatos.

**Campos:** `legacy_id_log`, `domain`, `event_id`, `status`, `reason_code`, `processado_em`.

**Fonte da criação:** `database/01_schema.sql`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_professional_control

Versão e estado da migração das áreas profissionais.

**Campos:** `id`, `schema_version`, `aplicado_em`.

**Fonte da criação:** `database/migrations/005_professional_areas.js`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_solicitacao_hospedagem

Solicitação, responsável, endereço em rascunho e concessão do vínculo.

**Campos:** `id_solicitacao`, `id_usuario`, `id_hotel`, `cnpj`, `endereco_rascunho`, `vinculo_concedido`, `criado_em`, `atualizado_em`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`; `id_hotel` → `tb_hotel.id_hotel`.

**Fonte da criação:** `database/migrations/005_professional_areas.js`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_idempotencia_profissional

Chave, impressão da operação e resposta para repetição segura.

**Campos:** `id`, `actor_id`, `operation`, `idempotency_key`, `request_fingerprint`, `result`, `criado_em`.

**Vínculos declarados na criação:** `actor_id` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/migrations/005_professional_areas.js`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_foto_guia

Metadados e organização das fotos do guia.

**Campos:** `id_foto`, `id_guia`, `url`, `legenda`, `principal`, `ordem`, `criado_em`, `storage_key`, `mime_type`, `bytes`, `largura`, `altura`, `excluida_em`, `criado_por`.

**Vínculos declarados na criação:** `id_guia` → `tb_guia.id_guia`.

**Fonte da criação:** `database/migrations/005_professional_areas.js`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

### tb_recuperacao_senha

Token em hash, expiração, uso/revogação e idempotência da redefinição.

**Campos:** `id_recuperacao`, `id_usuario`, `token_hash`, `expira_em`, `usado_em`, `revogado_em`, `criado_em`, `request_id`, `idempotency_key`, `payload_fingerprint`.

**Vínculos declarados na criação:** `id_usuario` → `tb_usuario.id_usuario`.

**Fonte da criação:** `database/migrations/005_professional_areas.js`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.

## Anexo C Rastreabilidade dos requisitos originais

A descrição vem da matriz original do Checkpoint 2. A situação abaixo foi atualizada para a base desta entrega e substitui as classificações de outubro somente para esta análise. Implementado no recorte respeita as condições de teste e publicação descritas no corpo.

| ID | Requisito | Situação | Atendimento na entrega |
| --- | --- | --- | --- |
| RF01 | Permitir cadastro de clientes. | Implementado | Cadastro de cliente, documentos, persistência e validação. |
| RF02 | Permitir login e autenticação de usuários. | Implementado | Senha e código de e-mail antes do JWT. |
| RF03 | Permitir pesquisa de hospedagens por destino, datas e quantidade de hóspedes. | Implementado | Cidade/bairro/UF, período e hóspedes. |
| RF04 | Listar hospedagens compatíveis com os critérios de pesquisa. | Implementado | Ofertas elegíveis e filtros; datas conferidas. |
| RF05 | Exibir detalhes das hospedagens, incluindo informações, comodidades, localização, fotos e valores. | Implementado | Apresentação, comodidades, localização, fotos e diárias. |
| RF06 | Permitir consultar quartos disponíveis e seus detalhes. | Implementado | Tipos de quarto e oferta por período. |
| RF07 | Verificar disponibilidade do quarto antes da confirmação da reserva. | Implementado | Conferência repetida e bloqueio/ocupação por datas. |
| RF08 | Permitir selecionar quarto e calcular o valor da reserva. | Implementado | Seleção e total calculado no servidor. |
| RF09 | Permitir confirmar reservas antecipadas. | Implementado no recorte | Confirmação após aprovação verificada do checkout de teste. |
| RF10 | Permitir consultar reservas realizadas. | Implementado | Reservas próprias, detalhe, agenda e pós-reserva. |
| RF11 | Permitir cancelar reservas conforme as regras definidas. | Implementado no recorte | Pendente sem cobrança; paga via pedido de estorno total humano. |
| RF12 | Integrar o pagamento da reserva ao Mercado Pago. | Implementado no teste | Mercado Pago Checkout Pro; operação comercial não certificada. |
| RF13 | Registrar e consultar o status do pagamento. | Implementado | Tentativas, consulta e histórico de situações. |
| RF14 | Controlar a regra de pagamento de até 7 dias antes da chegada. | Não implementado | Regra financeira de sete dias não aplicada. |
| RF15 | Permitir pesquisar guias. | Parcial | Catálogo/busca visual de guias; sem motor especializado de disponibilidade por especialidade. |
| RF16 | Permitir consultar guias internos e externos. | Implementado | Guias internos/externos com DTO público e condições de publicação. |
| RF17 | Permitir reservar guia interno. | Implementado | Pedido, aceite e pagamento independente do passeio interno. |
| RF18 | Permitir acessar informações e entrar em contato com guia externo. | Parcial | Contatos externos quando autorizados; não há contratação externa no checkout. |
| RF19 | Permitir avaliar guias após a utilização do serviço. | Somente modelado | Tabela de avaliação sem fluxo de avaliação do guia. |
| RF20 | Permitir registrar ocorrências relacionadas aos guias. | Implementado | Ocorrência, alvo e vínculos conferidos. |
| RF21 | Permitir ao administrador analisar ocorrências. | Implementado | ADMIN ativo e análise fundamentada/versionada. |
| RF22 | Permitir ao administrador aplicar penalidades a guias quando cabível. | Implementado | Ação explícita após procedência humana; vigência e revogação. |
| RF23 | Disponibilizar SAC/Chatbot ao cliente autenticado. | Implementado | Painel SAC autenticado. |
| RF24 | Permitir envio de mensagens ao chatbot. | Implementado | Mensagem, resposta e persistência própria. |
| RF25 | Enviar as mensagens do chatbot à API DeepSeek para processamento. | Condicionado | Chave/flag no servidor; timeout e FAQ de contingência. |
| RF26 | Apresentar respostas automatizadas geradas pelo serviço de IA. | Condicionado | IA quando habilitada; FAQ em falha/ambiente simulado. |
| RF27 | Permitir encaminhar uma solicitação para atendimento humano quando necessário. | Não implementado | Não há transferência a atendimento humano. |
| RF28 | Permitir ao operador de SAC/Ouvidoria visualizar e acompanhar solicitações de atendimento. | Somente modelado | OPERADOR_SAC sem painel de fila. |
| RF29 | Permitir ao operador de SAC/Ouvidoria registrar interações, encaminhamentos, respostas e encerramento de atendimentos. | Somente modelado | Sem gerenciamento humano de interações/encerramento. |
| RF30 | Permitir ao operador de SAC/Ouvidoria consultar informações da reserva e do atendimento necessárias para tratar a solicitação, respeitando suas permissões. | Não implementado | Sem consulta de operador ao conjunto reserva/atendimento. |
| RF31 | Permitir ao operador de SAC/Ouvidoria sinalizar uma solicitação como escalonada para outro responsável quando necessário. | Não implementado | Sem escalonamento humano. |
| RF32 | Registrar logs das ações relevantes realizadas no sistema. | Implementado | Auditoria por domínio e transação crítica. |
| RF33 | Associar os registros de log ao usuário, operação, data e horário correspondentes. | Implementado | Ator quando conhecido, operação, instante e correlação. |
| RF34 | Registrar eventos relevantes das interações com o SAC/Chatbot para rastreabilidade. | Implementado | Eventos de atendimento/mensagem, sem conteúdo no diff. |
| RF35 | Permitir controle do histórico das solicitações de atendimento. | Parcial | Histórico próprio de chatbot; não há ciclo operacional humano completo. |

| ID | Requisito não funcional | Evidência e limite |
| --- | --- | --- |
| RNF01 | Usabilidade: a interface deverá ser clara, intuitiva e consistente. | Interface consistente; não substitui estudo formal com usuários. |
| RNF02 | Responsividade: as telas deverão se adaptar a diferentes tamanhos de tela. | Layouts e testes em múltiplas larguras; axe em cenários claros/escuros. |
| RNF03 | Desempenho: as principais operações deverão apresentar tempo de resposta adequado. | Sem metas/carga em produção medidas; lotes e timeouts são controles, não benchmark. |
| RNF04 | Segurança: funcionalidades restritas deverão exigir autenticação e autorização adequadas. | JWT/MFA, conta ativa, perfil/propriedade e validação no backend. |
| RNF05 | Proteção de dados: dados pessoais e credenciais deverão ser armazenados de forma segura. | bcrypt, segredo no servidor, DTO reduzido; não implica proteção absoluta do cliente. |
| RNF06 | Integridade: reservas e disponibilidade de quartos deverão manter consistência e evitar conflitos. | Transações, locks e ocupação por período, com concorrência em MySQL real. |
| RNF07 | Integrações seguras: comunicação com Mercado Pago e DeepSeek deverá utilizar mecanismos seguros de transporte e autenticação. | HTTPS e identidade/host/referência de pagamento; IA sem autoridade de negócio. |
| RNF08 | Rastreabilidade: ações relevantes deverão ser registradas em logs. | Treze domínios, contexto e eventos ligados à operação. |
| RNF09 | Manutenibilidade: o software deverá ser organizado de forma modular e documentada. | Módulos/camadas, testes, contratos e lockfiles; separação de repositório não é rígida em todos os serviços. |
| RNF10 | Confiabilidade: falhas de integrações externas deverão ser tratadas sem comprometer a consistência dos dados internos. | Idempotência, rollback, intenção de estorno e estados incertos preservados. |
| RNF11 | Disponibilidade: o sistema deverá permanecer acessível durante as janelas previstas de operação. | Saúde/CI e procedimento de deploy; sem SLA nem ensaio de desastre completo. |
| RNF12 | Mensagens de erro: o sistema deverá fornecer mensagens claras sem expor informações sensíveis. | Códigos padronizados e mensagens orientadas ao usuário. |
| RNF13 | Privacidade: o sistema deverá coletar e armazenar somente dados necessários às finalidades previstas. | Exposição por finalidade; chat livre ainda pode conter dados inseridos pelo usuário. |
| RNF14 | Auditoria: registros de logs deverão possuir informações suficientes para investigação de operações e incidentes. | Ator/instante/resultado/motivo, correlação e diff permitido; política integral de retenção permanece pendente. |

## Anexo D Dependências diretas resolvidas

Versões extraídas dos dois package-lock.json. Dependências transitivas completas continuam nos lockfiles, que fazem parte das fontes da entrega. Dependências de documentação são separadas do runtime do produto.

### Backend

| Pacote | Versão resolvida | Grupo |
| --- | --- | --- |
| @aws-sdk/client-ses | 3.1183.0 | Execução |
| bcrypt | 6.0.0 | Execução |
| cors | 2.8.6 | Execução |
| dotenv | 16.6.1 | Execução |
| express | 4.22.3 | Execução |
| express-rate-limit | 7.5.1 | Execução |
| helmet | 8.3.0 | Execução |
| jsonwebtoken | 9.0.3 | Execução |
| multer | 2.5.0 | Execução |
| mysql2 | 3.24.6 | Execução |
| sharp | 0.35.6 | Execução |
| swagger-ui-express | 5.0.1 | Execução |
| winston | 3.19.0 | Execução |
| yamljs | 0.3.0 | Execução |
| zod | 4.6.7 | Execução |
| jest | 29.7.0 | Desenvolvimento/teste |
| supertest | 7.3.1 | Desenvolvimento/teste |

### Frontend e Android

| Pacote | Versão resolvida | Grupo |
| --- | --- | --- |
| @capacitor/android | 7.6.10 | Execução |
| @capacitor/core | 7.6.10 | Execução |
| @capacitor/preferences | 7.0.4 | Execução |
| @capacitor/splash-screen | 7.0.5 | Execução |
| @capacitor/status-bar | 7.0.6 | Execução |
| react | 19.3.1 | Execução |
| react-dom | 19.3.1 | Execução |
| react-router-dom | 7.18.6 | Execução |
| @axe-core/playwright | 4.14.1 | Desenvolvimento/teste |
| @capacitor/assets | 3.0.5 | Desenvolvimento/teste |
| @capacitor/cli | 7.6.10 | Desenvolvimento/teste |
| @playwright/test | 1.65.1 | Desenvolvimento/teste |
| @tailwindcss/vite | 4.3.5 | Desenvolvimento/teste |
| @types/node | 22.20.5 | Desenvolvimento/teste |
| @types/react | 19.3.0 | Desenvolvimento/teste |
| @types/react-dom | 19.3.0 | Desenvolvimento/teste |
| @vitejs/plugin-react | 6.3.0 | Desenvolvimento/teste |
| tailwindcss | 4.3.5 | Desenvolvimento/teste |
| typescript | 5.9.3 | Desenvolvimento/teste |
| vite | 8.3.8 | Desenvolvimento/teste |

## Anexo E Serviços e apresentação

Cada arquivo abaixo integra a base examinada. Nomes de serviço indicam responsabilidade técnica; não constituem permissões ou um botão adicional no produto.

### Serviços de aplicação

| Arquivo | Responsabilidade |
| --- | --- |
| src/services/audit-query.service.js | audit query |
| src/services/audit-reconciliation.service.js | audit reconciliation |
| src/services/audit-transition.service.js | audit transition |
| src/services/audit.service.js | audit |
| src/services/auth.service.js | auth |
| src/services/availability.service.js | availability |
| src/services/catalog.service.js | catalog |
| src/services/chatbot-database.service.js | chatbot database |
| src/services/checkout.service.js | checkout |
| src/services/deepseek.service.js | deepseek |
| src/services/domain-audit.service.js | domain audit |
| src/services/favorite.service.js | favorite |
| src/services/guide-approval.service.js | guide approval |
| src/services/hotel-reservations.service.js | hotel reservations |
| src/services/legacy-audit-query.service.js | legacy audit query |
| src/services/manager.service.js | manager |
| src/services/media.service.js | media |
| src/services/mfa-mail.service.js | mfa mail |
| src/services/mfa.service.js | mfa |
| src/services/occurrence.service.js | occurrence |
| src/services/password-recovery.service.js | password recovery |
| src/services/payment.service.js | payment |
| src/services/penalty.service.js | penalty |
| src/services/professional-workflow.service.js | professional workflow |
| src/services/refund.service.js | refund |
| src/services/reservation.service.js | reservation |
| src/services/restriction.service.js | restriction |
| src/services/sac-atendimento.service.js | sac atendimento |
| src/services/sac-faq.service.js | sac faq |
| src/services/search-history.service.js | search history |
| src/services/search.service.js | search |
| src/services/tour.service.js | tour |
| src/services/user.service.js | user |
| src/services/workflow.service.js | workflow |

### Arquivos de telas

| Arquivo | Responsabilidade |
| --- | --- |
| frontend/src/screens/AccountScreens.tsx | AccountScreens |
| frontend/src/screens/AuditLogsScreen.tsx | AuditLogsScreen |
| frontend/src/screens/CatalogScreens.tsx | CatalogScreens |
| frontend/src/screens/GuideRegisterScreen.tsx | GuideRegisterScreen |
| frontend/src/screens/LegacyAuditScreen.tsx | LegacyAuditScreen |
| frontend/src/screens/LoginScreen.tsx | LoginScreen |
| frontend/src/screens/OnboardingScreen.tsx | OnboardingScreen |
| frontend/src/screens/PasswordRecoveryScreens.tsx | PasswordRecoveryScreens |
| frontend/src/screens/PaymentScreens.tsx | PaymentScreens |
| frontend/src/screens/ProfessionalScreens.tsx | ProfessionalScreens |
| frontend/src/screens/RegisterScreen.tsx | RegisterScreen |
| frontend/src/screens/ReservationDetailScreen.tsx | ReservationDetailScreen |
| frontend/src/screens/ReservationScreens.tsx | ReservationScreens |
| frontend/src/screens/SplashScreen.tsx | SplashScreen |
| frontend/src/screens/UnavailableScreen.tsx | UnavailableScreen |
| frontend/src/screens/VerifyMfaScreen.tsx | VerifyMfaScreen |
| frontend/src/screens/WorkflowScreens.tsx | WorkflowScreens |

### Componentes e hooks de apresentação

| Arquivo | Responsabilidade |
| --- | --- |
| frontend/src/components/AuthLayout.tsx | AuthLayout |
| frontend/src/components/BottomNav.tsx | BottomNav |
| frontend/src/components/Chatbot.tsx | Chatbot |
| frontend/src/components/CityGrid.tsx | CityGrid |
| frontend/src/components/ConfirmDialog.tsx | ConfirmDialog |
| frontend/src/components/DestinationCombobox.tsx | DestinationCombobox |
| frontend/src/components/FormFields.tsx | FormFields |
| frontend/src/components/GuideBookings.tsx | GuideBookings |
| frontend/src/components/HotelReservations.tsx | HotelReservations |
| frontend/src/components/Icon.tsx | Icon |
| frontend/src/components/Logo.tsx | Logo |
| frontend/src/components/Page.tsx | Page |
| frontend/src/components/PhotoManager.tsx | PhotoManager |
| frontend/src/components/ProfessionalForms.tsx | ProfessionalForms |
| frontend/src/components/ReservationConfirmation.tsx | ReservationConfirmation |
| frontend/src/components/SearchBar.tsx | SearchBar |
| frontend/src/components/StaySummary.tsx | StaySummary |
| frontend/src/components/ThemeToggle.tsx | ThemeToggle |
| frontend/src/components/TourRequestForm.tsx | TourRequestForm |
| frontend/src/components/useCepAutofill.ts | useCepAutofill |

### Arquivos de roteamento HTTP

| Arquivo | Responsabilidade |
| --- | --- |
| src/routes/admin.routes.js | admin |
| src/routes/audit.routes.js | audit |
| src/routes/auth.routes.js | auth |
| src/routes/catalog.routes.js | catalog |
| src/routes/chatbot.routes.js | chatbot |
| src/routes/favorite.routes.js | favorite |
| src/routes/media.routes.js | media |
| src/routes/occurrence.routes.js | occurrence |
| src/routes/password-recovery.routes.js | password recovery |
| src/routes/payment.routes.js | payment |
| src/routes/professional.routes.js | professional |
| src/routes/reservation.routes.js | reservation |
| src/routes/search-history.routes.js | search history |
| src/routes/tour.routes.js | tour |
| src/routes/users.routes.js | users |
| src/routes/workflow.routes.js | workflow |

## Anexo F Comandos e automações

A lista identifica os comandos versionados. Comandos de migração, bootstrap, alteração de permissões, envio de e-mail, integração real ou deploy exigem o ambiente e a autorização correspondentes; listar um script não autoriza executá-lo contra produção.

### Comandos backend

| Script npm | Comando definido |
| --- | --- |
| `start` | `node src/server.js` |
| `dev` | `node --watch src/server.js` |
| `web:install` | `npm ci --prefix frontend --no-audit --no-fund` |
| `web:dev` | `npm run dev --prefix frontend` |
| `web:build` | `npm run build --prefix frontend` |
| `web:test` | `npm test --prefix frontend` |
| `check` | `node scripts/check-project.js` |
| `integrity` | `node scripts/check-integrity.js` |
| `db:migrate` | `node scripts/migrate.js` |
| `setup:local` | `node scripts/setup-local-env.js` |
| `test:docker` | `docker compose -f compose.integration.yaml run --build --rm tests` |
| `test:deploy` | `node scripts/test-deploy.js` |
| `checksums` | `node scripts/checksums.js` |
| `checksums:update` | `node scripts/checksums.js --write` |
| `test` | `jest --runInBand` |
| `test:unit` | `jest --runInBand tests/unit` |
| `test:http` | `jest --runInBand tests/http` |
| `test:db` | `jest --runInBand --config jest.db.config.cjs` |
| `test:coverage` | `jest --runInBand --coverage` |
| `test:tdd:red` | `node scripts/tdd-runner.js red` |
| `test:tdd:green` | `node scripts/tdd-runner.js green` |
| `test:tdd:refactor` | `node scripts/tdd-runner.js refactor` |

### Comandos frontend

| Script npm | Comando definido |
| --- | --- |
| `dev` | `vite` |
| `build` | `tsc --noEmit && vite build` |
| `typecheck` | `tsc --noEmit` |
| `preview` | `vite preview` |
| `test` | `node --test tests/*.test.mjs` |
| `test:e2e` | `playwright test` |
| `build:android` | `tsc --noEmit && vite build --mode android` |
| `android:sync` | `npm run build:android && cap sync android` |
| `android:add` | `cap add android` |
| `android:open` | `cap open android` |
| `android:apk` | `node scripts/android-build.mjs` |
| `android:test` | `node scripts/android-build.mjs --test` |

### Workflows

| Arquivo | Finalidade |
| --- | --- |
| .github/workflows/android-tests.yml | Sync, APK, testes/análise e artefatos Android. |
| .github/workflows/backend-tests.yml | Sintaxe, integridade, checksums, dependências, cobertura e MySQL real. |
| .github/workflows/frontend-tests.yml | Unitários, build e Playwright. |

### Scripts e utilitários versionados

- `scripts/audit-inventory.js`
- `scripts/audit-transition.js`
- `scripts/authorize-audit-inventory.py`
- `scripts/authorize-domain-audit-migration.py`
- `scripts/authorize-domain-audit-transition.py`
- `scripts/build-audit-catalog.js`
- `scripts/build-delivery.py`
- `scripts/check-integrity.js`
- `scripts/check-project.js`
- `scripts/check-release-http.js`
- `scripts/checksums.js`
- `scripts/generate-diagrams.py`
- `scripts/generate-technical-document.py`
- `scripts/inventory-final-docs.cjs`
- `scripts/lib/document-constraints.js`
- `scripts/mfa-local.js`
- `scripts/migrate.js`
- `scripts/p0-contracts.cjs`
- `scripts/preflight-deploy.js`
- `scripts/prepare-audit-readonly.js`
- `scripts/setup-local-env.js`
- `scripts/setup-mobile-tools.py`
- `scripts/setup-p0-hml.cjs`
- `scripts/tdd-runner.js`
- `scripts/test-deepseek.js`
- `scripts/test-deploy.js`
- `scripts/update-audit-runtime.js`
- `scripts/verify-android-apk.py`
- `scripts/verify-artifacts.py`
- `scripts/verify-delivery.py`

## Anexo G Catálogo de eventos de auditoria

São tipos de eventos declarados, e não contagens de execução. O resultado SUCESSO/FALHA/NEGADO e os fatos permitidos dependem do caminho.

| Evento | Domínio | Operação declarada |
| --- | --- | --- |
| USUARIO_CADASTRADO | USUARIO | INSERT |
| USUARIO_PERFIL_ALTERADO | USUARIO | UPDATE |
| USUARIO_STATUS_ALTERADO | USUARIO | UPDATE |
| AUTENTICACAO | SEGURANCA | AUTH |
| ALTERACAO_SENHA | SEGURANCA | UPDATE |
| REQUISICAO_RECUSADA | SEGURANCA | HTTP |
| ACESSO_NEGADO | SEGURANCA | AUTH |
| SESSAO_REVOGADA | SEGURANCA | AUTH |
| HOTEL_CADASTRADO | HOTEL | INSERT |
| HOTEL_ALTERADO | HOTEL | UPDATE |
| HOTEL_DESATIVADO | HOTEL | UPDATE |
| QUARTO_CADASTRADO | QUARTO | INSERT |
| QUARTO_ALTERADO | QUARTO | UPDATE |
| QUARTO_DESATIVADO | QUARTO | UPDATE |
| GUIA_CADASTRADO | GUIA | INSERT |
| GUIA_ALTERADO | GUIA | UPDATE |
| GUIA_DESATIVADO | GUIA | UPDATE |
| GUIA_APROVACAO | GUIA | UPDATE |
| GUIA_REPROVACAO | GUIA | UPDATE |
| VINCULO_GESTOR | GESTOR | INSERT |
| DESVINCULO_GESTOR | GESTOR | UPDATE |
| RESERVA_RASCUNHO_CRIADO | RESERVA | INSERT |
| RESERVA_ALTERADA | RESERVA | UPDATE |
| RESERVA_CANCELADA | RESERVA | UPDATE |
| PAGAMENTO_PRELIMINAR_CRIADO | PAGAMENTO | INSERT |
| OCORRENCIA_CRIADA | OCORRENCIA | INSERT |
| OCORRENCIA_ANALISADA | OCORRENCIA | UPDATE |
| REDE_CRIADO | REDE | INSERT |
| REDE_ALTERADO | REDE | UPDATE |
| REDE_ENCERRADO | REDE | UPDATE |
| ATENDIMENTO_CRIADO | ATENDIMENTO | INSERT |
| ATENDIMENTO_ALTERADO | ATENDIMENTO | UPDATE |
| ATENDIMENTO_ENCERRADO | ATENDIMENTO | UPDATE |
| MENSAGEM_CRIADO | MENSAGEM | INSERT |
| MENSAGEM_ALTERADO | MENSAGEM | UPDATE |
| MENSAGEM_ENCERRADO | MENSAGEM | UPDATE |
| PENALIDADE_CRIADO | PENALIDADE | INSERT |
| PENALIDADE_ALTERADO | PENALIDADE | UPDATE |
| PENALIDADE_ENCERRADO | PENALIDADE | UPDATE |
| RESERVA_CONFIRMADA | RESERVA | UPDATE |
| PAGAMENTO_STATUS_ATUALIZADO | PAGAMENTO | UPDATE |
| PAGAMENTO_ESTORNO | PAGAMENTO | UPDATE |
| PAGAMENTO_CHECKOUT_INICIADO | PAGAMENTO | INSERT |
| HOTEL_SOLICITACAO_CRIADA | HOTEL | INSERT |
| HOTEL_CADASTRO_ENVIADO | HOTEL | UPDATE |
| HOTEL_APROVACAO | HOTEL | UPDATE |
| HOTEL_REPROVACAO | HOTEL | UPDATE |
| GUIA_CADASTRO_ENVIADO | GUIA | UPDATE |
| HOTEL_FOTO_ADICIONADA | HOTEL | INSERT |
| HOTEL_FOTO_ALTERADA | HOTEL | UPDATE |
| HOTEL_FOTO_RETIRADA | HOTEL | DELETE |
| HOTEL_FOTO_REMOVIDA | HOTEL | DELETE |
| GUIA_FOTO_ADICIONADA | GUIA | INSERT |
| GUIA_FOTO_ALTERADA | GUIA | UPDATE |
| GUIA_FOTO_RETIRADA | GUIA | DELETE |
| GUIA_FOTO_REMOVIDA | GUIA | DELETE |
| QUARTO_FOTO_ADICIONADA | QUARTO | INSERT |
| QUARTO_FOTO_ALTERADA | QUARTO | UPDATE |
| QUARTO_FOTO_RETIRADA | QUARTO | DELETE |
| QUARTO_FOTO_REMOVIDA | QUARTO | DELETE |
| RECUPERACAO_SOLICITADA | SEGURANCA | INSERT |
| RECUPERACAO_RECUSADA | SEGURANCA | INSERT |
| SENHA_RECUPERADA | USUARIO | UPDATE |
| PASSEIO_SOLICITADO | RESERVA | INSERT |
| PASSEIO_ACEITO | RESERVA | UPDATE |
| PASSEIO_RECUSADO | RESERVA | UPDATE |
| PASSEIO_LIBERADO_PELO_GUIA | RESERVA | UPDATE |
| PESQUISA_REGISTRADA | USUARIO | INSERT |
| HISTORICO_PESQUISA_APAGADO | USUARIO | DELETE |

## Anexo H Evidências, fontes e manutenção documental

As fontes primárias desta edição são `src/`, `frontend/src/`, `database/`, os dois lockfiles, `src/docs/openapi.yaml`, os testes e as configurações de infraestrutura da base `929bf72`. A matriz original mantém a redação dos requisitos; sua avaliação atual está no anexo C.

Resultados locais de cidades: `docs/planos/cidades/validacao.json`. CI do PR 31: [backend e MySQL](https://github.com/luizferraresso/Codesync/actions/runs/47202146291), [frontend](https://github.com/luizferraresso/Codesync/actions/runs/47202146582) e [Android](https://github.com/luizferraresso/Codesync/actions/runs/47202146286). Os registros desta revisão documental incluem inventário, fontes, validação dos arquivos e consulta pública, sem credenciais.

Os quatro documentos possuem fonte Markdown, PDF para leitura e DOCX editável. Diagramas possuem fonte editável e PNG. Atualizações devem preservar o estado anterior e registrar versão/data, sem reescrever uma evidência histórica como se fosse execução atual. Os arquivos de apoio mantêm a distinção entre função integrada, publicação e modelo sem implementação.
