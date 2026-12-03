# Contratos REST e permissões — HospedJá

Correção local de 03/12/2026: `GET /api/v1/reservas/:id/historico` é exclusivo do titular ou ADMIN,
com cursor assinado, eventos reais de reserva/pagamento/estorno e contexto da contratação.
O detalhe de auditoria RESERVA/PAGAMENTO acrescenta contexto e link autorizado para a reserva;
gestores continuam sem acesso a esses domínios. Datas previstas não comprovam chegada ou conclusão.

Reservas novas capturam o contexto tipado v1 na transação de criação (`tb_reserva_contexto`, migração 009).
Eventos novos referenciam essa versão nos metadados. O contexto conserva nomes, itens, local comercial,
datas e horários civis; nenhum fuso é presumido. Legado sem referência é identificado como cadastro atual,
sem backfill nem reescrita de logs. Endereço completo continua restrito a CONFIRMADA/CONCLUIDA.
Para futura implantação: executar a migração e conceder somente SELECT/INSERT na nova tabela; preflight e
P7 conferem esses requisitos. Esta correção não foi publicada nem migrada na AWS.

Atualização de 01/12/2026: `GET /api/v1/admin/logs` e `GET /api/v1/admin/logs/:domain/:eventId` estão implementadas. ADMIN consulta todos os domínios; GESTOR_HOSPEDAGEM consulta HOTEL/QUARTO/GESTOR somente com vínculo ativo ao hotel, inclusive em detalhe/correlação. Filtros, cursor e limites no [relatório L4](auditoria/L4_RESULTADO.md) e no Swagger publicado.

Complemento: `GET /api/v1/admin/logs/legacy` e `GET /api/v1/admin/logs/legacy/:id` são exclusivos de ADMIN e consultam o arquivo completo preservado, sem alteração de dados. Filtros por ID/autor/resultado/classificação e período opcional, cursor assinado e detalhes sanitizados. [Guia do arquivo legado](auditoria/ARQUIVO_LEGADO.md).

Modo escuro (03/12/2026, branch `feat/modo-escuro`): **nenhuma rota nova nem permissão nova**. A escolha de tema é só do aparelho e não vai à API.

Depois da reserva (03/12/2026, branch `feat/experiencia-pos-reserva`): rota nova `GET /minhas-hospedagens/:hotelId/reservas` (só leitura) e campos novos em `GET /reservas/:id`. Nenhuma mutação, migração ou GRANT novo.

**Revisão: 28/10/2026.** Escopo atual, validado localmente; consulte [evidências](VERIFICACAO_E_LIMITACOES.md).

Prefixo dos endpoints de negócio: `/api/v1`. Resposta de sucesso: `{ "data": ... }`; falha: `{ "error": { "code": "...", "message": "..." } }`.

Perfis: `CLIENTE`, `ADMIN`, `OPERADOR_SAC`, `GESTOR_HOSPEDAGEM`, `GUIA`. O perfil **nunca** é fornecido no cadastro público e é sempre consultado no banco, não confiado do JWT.

## Endpoints

| Método | Caminho | Permissão | Efeito |
|---|---|---|---|
| GET | `/health` (sem prefixo) | Público | Verifica processo e conexão MySQL |
| POST | `/auth/register` | Público, limitador de tentativas (10/hora por IP, somado ao cadastro de guia) | Cria CLIENTE; bcrypt. Duplicidade responde `409 CADASTRO_INDISPONIVEL` sem revelar se é e-mail ou CPF |
| POST | `/auth/login` | Público, limitador de tentativas | Emite JWT com sub ID e sv (versão da sessão) |
| PATCH | `/auth/password` | Autenticado | Valida senha atual, atualiza hash/versão atomicamente e revoga tokens anteriores |
| GET | `/usuarios/me` | Autenticado | Próprio perfil sem hash |
| PATCH | `/usuarios/me` | Autenticado | Atualiza nome, telefone e nascimento |
| GET | `/usuarios` | ADMIN | Lista 100 perfis sem hashes |
| POST | `/usuarios` | ADMIN | Cadastra GUIA, GESTOR_HOSPEDAGEM ou OPERADOR_SAC com senha criptografada |
| GET | `/usuarios/:id` | ADMIN | Obtém perfil sem hash |
| PATCH | `/usuarios/:id/status` | ADMIN | Altera status da conta |
| GET | `/hoteis`, `/hoteis/:id` | Público | Lista ativos; ADMIN vê também inativos |
| GET | `/hoteis/destinos?q=` | Público; 60/min por IP | Até 8 cidades/bairros de hotéis publicados, sem acento e sem diferenciar caixa; q entre 2 e 60 caracteres |
| GET | `/pesquisas` | Autenticado | Até 5 buscas recentes da própria conta, sem duplicadas, com destino, datas e hóspedes |
| POST | `/pesquisas` | Autenticado; 30/min por conta | Registra destino escolhido e período; nunca texto livre; transação auditada no domínio USUARIO |
| DELETE | `/pesquisas` | Autenticado; 30/min por conta | Apaga todo o histórico da própria conta, com auditoria |
| POST | `/hoteis` | ADMIN | Cria hotel |
| PATCH | `/hoteis/:id` | ADMIN ou gestor associado | Atualiza dados autorizados |
| DELETE | `/hoteis/:id` | ADMIN | Desativação lógica |
| POST | `/hoteis/:id/gestores` | ADMIN | Vincula usuário GESTOR_HOSPEDAGEM ativo ao hotel |
| DELETE | `/hoteis/:id/gestores/:usuarioId` | ADMIN | Desativa vínculo do gestor com hotel |
| GET | `/quartos`, `/quartos/:id` | Público | Lista disponíveis de hotel ativo; ADMIN vê todos |
| POST | `/quartos` | ADMIN ou gestor associado ao hotel | Cria tipo de quarto |
| PATCH | `/quartos/:id` | ADMIN ou gestor associado | Atualiza tipo de quarto |
| DELETE | `/quartos/:id` | ADMIN ou gestor associado | Desativação lógica |
| GET | `/guias`, `/guias/:id` | Público | Guias ativos aprovados; documentos privados ocultos |
| POST | `/guias` | ADMIN | Cria guia interno/externo |
| PATCH | `/guias/:id` | ADMIN ou próprio guia interno | Guia não edita aprovação nem status |
| DELETE | `/guias/:id` | ADMIN ou próprio guia interno | Desativação lógica |
| GET | `/reservas`, `/reservas/:id` | Proprietário ou ADMIN | Lê próprias reservas (ADMIN: todas). Reserva de passeio traz o bloco `passeio` (guia, data, situação); contato do guia só depois do pagamento. O detalhe (`/reservas/:id`) de reserva de quarto traz `hospedagem` (hotel, horários, bairro/cidade/UF) e `pago_em`; endereço completo e telefone/e-mail do hotel só com a reserva paga (CONFIRMADA ou CONCLUIDA) |
| POST | `/reservas` | Autenticado | Cria reserva PENDENTE. Com `id_tipo_quarto` (e `quantidade_quartos`), o servidor confere a publicação, a capacidade e a disponibilidade nas datas sob bloqueio e calcula o total (409 `QUARTO_SEM_VAGA`); limite de 10 reservas/min por conta (429 `MUITAS_RESERVAS`); sem quarto, é um rascunho de total zero. Nunca aceita preço do cliente |
| PATCH | `/reservas/:id` | Proprietário ou ADMIN | Edita observações de pendente |
| DELETE | `/reservas/:id` | Proprietário ou ADMIN | Cancela reserva PENDENTE sem pagamento pendente ou aprovado (tentativas recusadas/expiradas não impedem). Com pagamento ligado, confere antes o Mercado Pago (503 sem resposta). 30/min por conta |
| POST | `/reservas/:id/checkout` | Somente o titular | Exige `Idempotency-Key` (UUID) e `PAYMENTS_ENABLED=true` (senão 503). Cria pagamento PENDENTE e preferência do Checkout Pro; devolve só a URL validada. 409 `QUARTO_SEM_VAGA` se perdeu a vaga (reconferida sob bloqueio antes do pagamento); 409 para reserva não pendente, sem total, já paga, checkout em andamento, link vencido ainda em conferência (`PAGAMENTO_EM_VERIFICACAO`) ou passeio ainda sem aceite do guia (`AGUARDANDO_ACEITE_GUIA`). O link vence em 30 minutos; tentativas anteriores são conferidas antes (503 sem resposta). 10/min por conta |
| GET | `/reservas/:id/pagamento` | Proprietário ou ADMIN | Consulta o Mercado Pago e aplica a transição conferida (aprovado confirma a reserva, inclusive aprovação tardia numa tentativa anterior; link vencido sem pagamento expira); nunca devolve o ID da transação externa. 30/min por conta |
| POST | `/passeios` | Autenticado | Solicita passeio com guia: cria uma reserva própria do passeio (PENDENTE, sem quarto) e a contratação em `tb_reserva_guia`. Exige `Idempotency-Key` (UUID). Valor = diária do guia, lida no servidor e congelada (preço do cliente: 422). Só guia interno aprovado, ativo, publicado e com diária (senão 404); não contrata a si mesmo; data de amanhã até 180 dias; 409 para dia já ocupado, solicitação repetida ou 5 pendentes. 10/min por conta |
| GET | `/minhas-hospedagens/:hotelId/reservas` | GESTOR_HOSPEDAGEM com vínculo ativo ao hotel, ou ADMIN | Só leitura. Outro hotel: 404; outros perfis: 403. Filtros `de`, `ate` (AAAA-MM-DD, até 366 dias; padrão: 30 dias atrás a ~6 meses) e `status`; até 100 reservas. Hóspede: nome completo, e-mail, telefone e observações só em reserva paga; nas demais, o primeiro nome. Nunca CPF |
| GET | `/guias/me/contratacoes` | GUIA | Só as contratações do próprio guia; cliente pelo primeiro nome até o pagamento, depois nome, e-mail e telefone |
| POST | `/guias/me/contratacoes/:id/aceitar` | GUIA dono da contratação | Bloqueia o guia na transação; um passeio por dia (409 `GUIA_OCUPADO`); recusa automaticamente as outras pendentes do mesmo dia. Contratação de outro guia: 404. 30/min por conta |
| POST | `/guias/me/contratacoes/:id/recusar` | GUIA dono da contratação | Contratação e reserva do passeio passam a CANCELADA |
| POST | `/guias/me/contratacoes/:id/liberar` | GUIA dono da contratação | Desfaz um aceite só antes de qualquer tentativa de pagamento (409 `PAGAMENTO_INICIADO`) e nunca depois de pago (409 `PASSEIO_PAGO`) |
| GET | `/pagamentos/retorno` | Público | URL de retorno do checkout: só redireciona (303) para a tela de status; não altera nada |
| GET | `/pagamentos/configuracao` | Público | Informa se o pagamento online está ligado, sem segredos |
| GET | `/pagamentos`, `/pagamentos/:id` | Proprietário ou ADMIN | Histórico próprio, sem transação externa no retorno ao cliente |
| POST | `/pagamentos` | ADMIN | Lançamento preliminar PENDENTE, sem cobrança (legado; um checkout posterior do cliente expira esse lançamento) |
| GET | `/ocorrencias`, `/ocorrencias/:id` | Autor ou ADMIN | Consulta próprio registro |
| POST | `/ocorrencias` | Autenticado | Abre ocorrência; valida propriedade/coerência das reservas e alvos informados |
| PATCH | `/ocorrencias/:id/analise` | ADMIN | Análise e decisão HUMANA, sem punição |
| GET | `/favoritos` | Autenticado | Lista os IDs das hospedagens favoritas da própria conta |
| PUT | `/favoritos/:hotelId` | Autenticado | Favorita hospedagem publicada (idempotente; rascunho ou inexistente = 404; limite 200) |
| DELETE | `/favoritos/:hotelId` | Autenticado | Remove dos favoritos da própria conta (idempotente) |
| POST | `/chatbot/mensagem` | Autenticado, 20 mensagens/min por IP | SAC (chatbot): responde pelo FAQ local ou, com chave configurada no servidor, pelo DeepSeek; grava atendimento e mensagens da própria conta, com auditoria. `id_atendimento` só continua conversa ABERTA do próprio usuário |
| GET | `/chatbot/atendimentos/:id/historico` | Somente o dono do atendimento | Histórico da conversa; de outro usuário responde 404 |
| GET | `/chatbot/hoteis` | Autenticado | Hospedagens publicadas usadas como contexto do SAC (filtro opcional `cidade`) |

Hóspedes e atendimento por operador do SAC estão modelados em MySQL, **mas não receberam CRUD HTTP nesta primeira versão de API**. Não confundir estrutura de banco preparada com endpoint implementado. Reservas de guia (`tb_reserva_guia`) passaram a ser usadas pelo passeio com guia (rotas acima).

## Sessão, paginação e limites

JWT `sv` deve corresponder a `tb_usuario.token_version`; conta precisa estar ativa. O papel vem do banco. Após trocar a senha, fazer novo login. Bcrypt/cadastro/troca limitam senhas novas a 72 bytes UTF-8, com mínimo de 10 caracteres.

GET das listas `/hoteis`, `/quartos` e `/guias` aceita `limit` de 1 a 100 (padrão 100) e `offset` de 0 a 1000000 (padrão 0); filtra visibilidade antes do limite. As demais listagens mantêm limites internos, sem essa paginação. `GET /hoteis` também aceita `cidade`, `uf`, `bairro`, `checkin`, `checkout` e `hospedes` (1 a 50), com validação Zod estrita (422). UF/bairro exigem cidade; datas sempre em par, check-in de amanhã até 365 dias e até 30 noites. Cidade e bairro são comparados sem acento/caixa. Retorna somente ofertas compatíveis, por menor preço por noite, com `oferta` (quarto, capacidade, quartos necessários, diária por unidade, noites e total). Sem datas, noites/total são nulos e só a capacidade/estoque cadastrado é considerado.

Consultas individuais podem permitir registro inativo ao ADMIN ou proprietário autorizado, conforme o domínio.

IDs são strings dentro de BIGINT UNSIGNED; quantidades e valores respeitam tipos SQL. `quantidade_disponivel` admite até 65535 e não significa disponibilidade por período.

Health não usa envelope data: retorna `{status:"ok",service:"hospedja-api"}`. `/openapi.json` retorna a própria especificação; troca de senha usa 204 sem corpo.

## Exemplos de JSON

Registro: `POST /auth/register`

```json
{"nome":"Maria","email":"maria@example.com","senha":"TesteForte#2026","telefone":"34999998888"}
```

Cadastrar gestor: `POST /usuarios` (ADMIN):

```json
{"nome":"Novo Gestor","email":"gestor.novo@example.com","senha":"GestorSeguro#2026","tipo_usuario":"GESTOR_HOSPEDAGEM"}
```

Vincular gestor: `POST /hoteis/1/gestores` (ADMIN):

```json
{"id_usuario":"3"}
```

Quarto: `POST /quartos` (ADMIN ou gestor do hotel informado):

```json
{"id_hotel":"1","nome":"Suite Executive","tipo":"SUITE","capacidade":2,"valor_diaria":289.90,"quantidade_disponivel":3}
```

Rascunho de reserva: `POST /reservas` (não bloqueia disponibilidade):

```json
{"checkin":"2027-06-15","checkout":"2027-06-20","quantidade_hospedes":2,"observacoes":"Viagem demonstrativa"}
```

Reserva de quarto, com total calculado no servidor: `POST /reservas`:

```json
{"checkin":"2027-06-15","checkout":"2027-06-20","quantidade_hospedes":2,"id_tipo_quarto":"9","quantidade_quartos":1}
```

Ocorrência: `POST /ocorrencias`:

```json
{"tipo_alvo":"HOTEL","id_alvo":"1","tipo_ocorrencia":"INFORMACAO_INCORRETA","descricao":"Descricao ficticia para demonstracao de ocorrencia"}
```

Análise humana: `PATCH /ocorrencias/1/analise` (ADMIN):

```json
{"status":"IMPROCEDENTE","analise":"Registro avaliado manualmente, sem evidencias suficientes."}
```

## Contratos e histórico do Checkpoint 2

- A classe `Hospedagem` é a tabela `tb_hotel`; `Quarto` corresponde a `tb_tipo_quarto`, refletindo o DER v4 (Parte 1).
- Logs novos de autenticação, alterações, reservas, cancelamentos e decisões usam os destinos canônicos por domínio, com transação e sanitização. A `tb_log` permanece como arquivo histórico somente leitura. O documento técnico atribui logs a **RF32–RF34**, e RF26 ao chatbot (divergência em `message.txt`).
- A reserva só é confirmada depois que o backend consulta o Mercado Pago e confere referência, valor, moeda e ambiente do pagamento (modo de teste). A política de prazo de 7 dias do diagrama de sequência, a disponibilidade por datas e o webhook assinado **ainda não são implementados**.
- A ocorrência não gera penalidade automática. O módulo `tb_penalidade` existe no banco para etapa posterior, conforme o documento de punições.
- Campo `senha_hash` jamais retorna por HTTP. `documento_identidade` de guias externos e internos não é divulgado em consulta pública. Conexões ficam em variáveis de ambiente.

## Códigos HTTP

- `200` consulta/edição; `201` cadastro/criação; `204` troca de senha;
- `400` JSON malformado; `401` login/token inválido; `403` falta de permissão;
- `404` registro/rota ausente; `409` duplicado ou transição não permitida;
- `413` corpo JSON acima de 100kb;
- `422` campo inválido, FK inexistente ou regra simples de entrada; `429` limite de tentativas; `500` falha inesperada.

## Pendências para validação final

- Manter/ampliar os testes de integração já aprovados em MySQL 8.0/8.4.
- Completar contratos de resposta OpenAPI e cenários das funcionalidades futuras; abrir Swagger não garante todo o contrato.
- Exercitar permissões e TLS no ambiente AWS real, ainda sem acesso nesta revisão.
- Revisar permissões de operações administrativas em produção, controles de concorrência, disponibilidade, preços, pagamentos e auditoria transacional.

## Decisões humanas e estornos — implementação local de 03/12/2026

Contrato ativo: `src/docs/openapi.yaml`. Versão anterior preservada em [ROTAS_E_PERMISSOES_60754d7.md](revisao-estornos-2026-12-03/ROTAS_E_PERMISSOES_60754d7.md).

| Método | Caminho | Permissão e efeito |
| --- | --- | --- |
| GET/POST | `/reservas/:id/estorno` | Titular, ADMIN ou profissional do próprio serviço; consultar ou pedir análise de estorno total; sem envio de valor/ID externo |
| GET | `/admin/estornos` e `/admin/estornos/:id` | ADMIN; fila e histórico local sem IDs financeiros externos |
| POST | `/admin/estornos/:id/decisao` | ADMIN ativo sem conflito de interesse, versão esperada e motivo; autoriza ou recusa, sem chamar refund |
| POST | `/admin/estornos/:id/executar` | ADMIN; retoma intenção durável com a mesma chave; pré-consulta recursos financeiros |
| POST | `/admin/estornos/:id/conciliar` | ADMIN; consulta sem enviar novo refund, pode concluir o estado local confirmado |
| PATCH | `/ocorrencias/:id/analise` | ADMIN ativo sem conflito, `versao_esperada` e análise; grava histórico imutável e não aplica pena |
| POST | `/ocorrencias/:id/penalidades` | ADMIN ativo; versão PROCEDENTE com decisão humana; tipo/motivo/fim; uma pena por decisão |
| POST | `/admin/penalidades/:id/revogar` | ADMIN ativo sem conflito, versão e motivo; preserva histórico e demais restrições |
| GET | `/penalidades/me` | Próprios alvos ou vínculos profissionais; ADMIN vê todos; sem relato de terceiros |
| GET | `/admin/penalidades` | ADMIN; penalidades validadas |

`OPERADOR_SAC` não recebe poder financeiro ou disciplinar. A restrição não impede login, consulta da conta, reservas existentes ou acompanhamento financeiro. Advertência não bloqueia. Suspensão/bloqueio impedem novas contratações e publicação apenas do alvo; editar um rascunho não publica o recurso. Novos endpoints sensíveis usam limite por conta, validação estrita, versão e unicidade no banco.
