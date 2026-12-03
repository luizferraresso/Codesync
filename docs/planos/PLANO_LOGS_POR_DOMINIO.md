# Plano técnico — gravação e visualização de logs por domínio

**Plano histórico de 30/11/2026, executado em 01/12/2026.** O texto abaixo preserva a proposta original; o estado implementado, a escolha de gravação síncrona e as evidências estão no [relatório L0–L6](../auditoria/L6_RESULTADO.md).

## 1. Inventário real e objetivo

Hoje `src/middlewares/audit.js` observa o término das requisições mutantes e chama `src/services/audit.service.js`. O serviço grava em `tb_log` e no Winston. A persistência no banco é best-effort e ocorre depois da resposta. O schema possui oito tabelas setoriais, mas elas não são o destino automático desse middleware. Não há `CREATE TRIGGER` de auditoria no schema atual; confirmar também as triggers efetivamente existentes no RDS antes de mudar o mecanismo.

Objetivo futuro: cada evento deve ter um domínio e destino explícitos, com histórico pesquisável, autor, entidade, resultado, motivo e correlação. Preservar evidência de autenticação, negações e falhas sem forçá-las em tabelas cujo registro de negócio não existe.

## 2. Etapa L0 — catálogo de eventos e destinos

Criar um catálogo versionado de eventos. Não inferir a entidade apenas de índices fixos de uma URL. Cada linha da matriz deve indicar produtor, campos autorizados, destinatário, política transacional, retenção e autorização de leitura.

| Eventos/domínio | Tabela existente ou proposta | Situação e regra de mapeamento |
| --- | --- | --- |
| Rede: criar, editar, desativar | `tb_log_rede_hotel` | Existente; FK `id_rede`; API de rede ainda não está completa |
| Hotel: criar, editar, desativar | `tb_log_hotel` | Existente; usar `id_hotel` retornado pelo serviço |
| Vínculo de gestor: VINCULO_GESTOR/DESVINCULO_GESTOR | `tb_log_admin_hotel` | Existente; requer `id_admin_hotel`, não somente o ID do hotel ou usuário |
| Quarto: criar, editar, indisponibilizar | `tb_log_tipo_quarto` | Existente; FK `id_tipo_quarto` |
| Reserva: rascunho, edição, cancelamento e futuros eventos comerciais | `tb_log_reserva` | Existente; complementar `tb_reserva_status`, que continua sendo histórico de estados |
| Pagamento: preliminar e futuros eventos do provedor | `tb_log_pagamento` | Existente; complementar `tb_pagamento_status`; origem externa deve ser identificável |
| Mensagem SAC: registrar/encaminhar/metadados | `tb_log_mensagem` | Existente; serviço de mensagens ainda futuro; não copiar conteúdo integral |
| Penalidade: aplicação/revisão/revogação | `tb_log_penalidade` | Existente; fluxo de penalidades ainda futuro |
| Guia: cadastrar, editar, aprovar, reprovar, desativar | **`tb_log_guia` a criar** | Não há tabela específica de guia; não gravar em log de hotel por aproximação |
| Usuário: cadastro, perfil, mudança de status | **`tb_log_usuario` a criar** | Não há tabela específica; nunca incluir CPF, senha/hash ou token em diferenças |
| Autenticação, troca de senha, sessão revogada, acesso negado, falha sem entidade | **`tb_log_seguranca` a criar** | Aceitar sujeito/entidade nulos; distinguir usuário autor e usuário alvo; não registrar credenciais |
| Ocorrência: abertura e análise humana | **`tb_log_ocorrencia` a criar** | Não equivale ao log de penalidade; usar ID da ocorrência |
| Atendimento: abertura, mudança de responsável e encerramento | **`tb_log_atendimento` a criar** | Separar ciclo do atendimento das mensagens individuais |
| Tipo legado desconhecido ou referência irrecuperável | Arquivo/tabela histórica de `tb_log`, somente leitura | Preservar sem inventar vínculos nem descartar evento |

Eventos atuais incluem CADASTRO, AUTENTICACAO, ALTERACAO_SENHA, GUIA_APROVACAO, GUIA_REPROVACAO, VINCULO_GESTOR/DESVINCULO_GESTOR e nomes derivados de recurso/método HTTP. O cadastro de guia passa por `/auth/register/guide`, e a aprovação passa por `/admin/guias/:id/...`: esses caminhos mostram por que a URL sozinha é insuficiente para mapear o domínio.

**Entrega L0:** arquivo de documentação com todos os eventos realmente produzidos e uma lista de eventos futuros. Um evento deve possuir um destino canônico; uma operação que altera reserva e pagamento produz eventos diferentes, correlacionados pela mesma operação.

## 3. Etapa L1 — adaptar o schema e a política de exclusão

As tabelas setoriais atuais possuem `acao ENUM('INSERT','UPDATE','DELETE')`, uma FK obrigatória, campo alterado e valores anterior/novo. Isso não acomoda sozinho aprovação, negação, falha ou evento externo. Planejar migração aditiva que preserve colunas e leitores antigos durante a transição.

Adicionar campos comuns propostos:

| Campo | Uso |
| --- | --- |
| `event_id` | UUID imutável UNIQUE, criado antes de gravar; deduplicação do evento lógico |
| `request_id` e `operation_id` | Correlação entre requisição, worker e múltiplos eventos de uma operação |
| `evento` | Nome semântico versionado, por exemplo `GUIA_APROVACAO` |
| `resultado` | SUCESSO/FALHA/NEGADO; independente do método HTTP |
| `motivo` | Texto curto sanitizado; não aceitar payload irrestrito |
| `origem` | API, WORKER, WEBHOOK, OPERADOR, MIGRACAO |
| Autor/perfil/sujeito | Autor humano ou sistema; distinguir sujeito afetado do autor |
| `entidade_id_original` | Snapshot estável do identificador, mesmo se a FK opcional for desligada depois |
| `ocorrido_em`, `registrado_em` | UTC com precisão definida; separar instante conhecido do instante de importação |
| `legacy_source`, `legacy_id_log` | Origem e ID antigos, com índice UNIQUE para backfill reiniciável |
| Metadados/diff | Apenas campos expressamente autorizados; tamanho e formato validados |

Manter `acao` como operação CRUD quando existir, sem forçar `GUIA_APROVACAO` no enum antigo. Para eventos sem mudança de linha, definir a representação no novo contrato e tornar a coluna antiga opcional onde necessário. Um evento pode conter um diff JSON com vários campos; decidir essa regra antes de criar unicidade para não produzir dez cópias do mesmo `event_id` em uma tabela.

As FKs atuais de logs setoriais são `NOT NULL` e `ON DELETE RESTRICT`. Registrar DELETE antes de apagar a entidade bloquearia a exclusão; registrar depois falharia por referência ausente. Escolher e testar uma política:

1. Preferir desativação lógica quando já corresponde ao negócio atual.
2. Quando exclusão física for necessária, preservar o ID original no evento e tornar a referência viva opcional, com `SET NULL`, ou manter identidade histórica desacoplada e imutável. Não usar `CASCADE` para apagar auditoria junto com a entidade.
3. Para falhas de criação e autenticação desconhecida, a ausência de ID é legítima. Usar o log de segurança ou evento de tentativa do domínio, sem inventar uma FK válida.

Criar índices por `(entidade, ocorrido_em, id)`, autor/data, evento/data, resultado/data e request ID. Avaliar volume e plano de execução; evitar indexar JSON inteiro ou criar filtros sem limites.

## 4. Etapa L2 — contrato de gravação e produtores

Propor `src/services/domain-audit.service.js` e `src/repositories/domain-audit.repository.js`. Um contrato de evento inclui:

```text
eventId, domain, event, operation, entityId, actorId, actorProfile,
result, reason, requestId, operationId, occurredAt, origin, safeChanges
```

O serviço valida domínios/eventos contra uma allowlist e o repositório usa uma tabela/PK fixa por domínio. Nunca aceitar nome de tabela, coluna ou expressão SQL de query/body HTTP. Separar formatadores de diff por recurso e aplicar limite de tamanho. Dados sensíveis são omitidos; para mudança de senha, registrar somente que houve alteração e revogação.

Refatoração dos produtores:

1. Serviços de hotel, quarto, guia, reserva, pagamento, gestor e ocorrência emitem o evento de sucesso com o ID retornado pela operação, antes do commit.
2. Passar a mesma conexão/transação para a gravação do evento. Erro de auditoria crítica deve reverter a operação, conforme política definida para o domínio; isso muda o comportamento atual e exige avaliação explícita de disponibilidade.
3. Se processamento assíncrono for necessário, gravar uma **outbox na mesma transação** do negócio. Worker distribui para a tabela correta com `event_id` UNIQUE. A fila em memória ou callback `finish` não fornece essa garantia.
4. Middleware HTTP passa a produzir eventos de segurança/transportes falhos e metadados da requisição; não duplica o sucesso emitido pelo serviço. Usar `res.locals` somente como marcação auxiliar, nunca como única garantia de entrega.
5. Negação, validação, autenticação falha e erro com rollback devem ser gravados fora da transação revertida, em canal próprio e com recuperação. Não impedir que um log de falha desapareça junto com o rollback que ele deveria explicar.
6. Jobs/webhooks e comandos CLI também usam o contrato; não dependem de existir uma requisição Express.

No `manager.service.js`, preservar o ID do vínculo antes de desativá-lo. No cadastro de guia, guardar IDs de usuário e guia produzidos atomicamente. Na reserva/pagamento, correlacionar histórico de estado e evento sem substituir um pelo outro. Winston continua com registros operacionais sanitizados e `event_id`/request ID, sem assumir que o console substitui a trilha persistida.

**Aceite L2:** uma mutação gera um evento canônico; rollback não deixa log de sucesso; reinício não perde outbox; duplicação de entrega não cria outro evento; falhas/negações continuam visíveis.

## 5. Etapa L3 — transição e migração de `tb_log`

Não executar `INSERT INTO nova SELECT * FROM tb_log`: estruturas, enums, IDs e significado são diferentes.

1. Inventariar volume por `entidade`, `acao`, `operacao`, origem e IDs nulos. Conferir triggers existentes com `information_schema.triggers`, consumidores, permissões e relatórios. Registrar data e limites do inventário.
2. Fazer snapshot/backup e ensaiar restauração em homologação. Aplicar as novas estruturas sem remover a tabela atual.
3. Introduzir um marco/cutover de UTC e `id_log` máximo para separar legado de novos eventos. Garantir que relógio/ordem por ID não seja a única deduplicação.
4. Ativar escrita dupla temporária com o mesmo `event_id` e comportamento de falha definido. Para os eventos de sucesso críticos, nova gravação/outbox deve estar na transação de negócio; não criar duas gravações independentes no middleware.
5. Executar backfill em lotes por chave, com checkpoint persistido, contagens, reexecução e transações curtas. Usar `legacy_source='tb_log'` + `legacy_id_log` UNIQUE.
6. Mapear somente dados conhecidos. Log antigo tem resultado/motivo e metadados de rota, mas normalmente não contém valores anteriores/novos. Preencher esses campos como desconhecidos, sem reconstituir “antes/depois” fictícios a partir do estado atual.
7. Para vínculos de gestor e outras referências que não podem ser recuperadas com certeza, manter o evento histórico no arquivo de legado, com explicação do motivo. Não associar o registro atual mais parecido por heurística.
8. Manter o timestamp antigo como `ocorrido_em` quando disponível; `registrado_em` indica o backfill. Preservar autor, perfil e motivo conhecido sem enriquecer com PII atual desnecessária.
9. Reconciliar por lote e no total: quantidade por domínio/resultado, eventos não mapeados, referências válidas, duplicatas e amostra de request IDs. Não comparar somente o total bruto quando houver um evento com vários detalhes de campos.
10. Encerrar escrita dupla apenas após um período de homologação, com alerta para escrita na tabela antiga e confirmação de todos os consumidores migrados.

**Destino recomendado para `tb_log`:** renomear/arquivar ou manter somente leitura durante a retenção definida; remover privilégios de INSERT/UPDATE/DELETE da aplicação sobre o legado no cutover. Não remover a tabela no mesmo deploy que muda os produtores. Um DROP futuro exige política de retenção, restauração ensaiada e confirmação do responsável. O modo de rollback deve reativar o leitor antigo sem descartar os novos eventos; manter a nova escrita/outbox até reconciliar eventos do período.

## 6. Etapa L4 — consultas e API de leitura

Criar uma visão/repositório unificado com colunas compatíveis, usando `UNION ALL`, incluindo origem e chave composta do evento. IDs sequenciais de tabelas diferentes podem colidir; a identidade exposta deve conter `domain + event_id`, nunca somente o número local.

Exemplo conceitual **após** a adaptação do schema:

```sql
SELECT 'HOTEL' AS dominio,event_id,evento,resultado,id_usuario,
       entidade_id_original,ocorrido_em,motivo
FROM tb_log_hotel
UNION ALL
SELECT 'RESERVA',event_id,evento,resultado,id_usuario,
       entidade_id_original,ocorrido_em,motivo
FROM tb_log_reserva;
```

Estender explicitamente para os demais domínios. Não é SQL executável contra o schema atual, que ainda não contém essas colunas. Consultas comuns: linha do tempo de uma reserva, cadeia pagamento/webhook, decisão de guia com autor/motivo e tentativas de acesso negado por intervalo. Cada uma deve ter filtro de período, limite e índices adequados.

Rotas propostas:

- `GET /api/v1/admin/logs`: filtros de domínio, entidade, evento, resultado, usuário, request ID e intervalo UTC.
- `GET /api/v1/admin/logs/:domain/:eventId`: detalhe sanitizado e correlação.
- Exportação posterior com autorização, limite, trilha da própria exportação e proteção contra fórmulas em CSV.

ADMIN é o leitor inicial. Gestor só poderá ler seus hotéis quando houver regra explícita e filtro de propriedade no servidor. Não expor logs pela consulta pública de catálogo. Adotar paginação por cursor composto estável `(ocorrido_em, domínio, event_id)` ou mecanismo equivalente comprovado; aplicar limites e timeout para união entre tabelas. Validar filtros com Zod e parâmetros SQL.

## 7. Etapa L5 — tela e operação

Criar tela administrativa futura com:

1. Filtros com intervalo padrão limitado, busca por request ID, domínio, entidade, usuário e resultado.
2. Tabela com data/hora, evento em linguagem clara, autor, alvo, resultado e motivo curto.
3. Painel de detalhes com campos alterados permitidos, correlação e origem do dado; legado importado deve ser identificável.
4. Datas exibidas em `America/Sao_Paulo`, com opção de UTC; armazenamento permanece UTC.
5. Links para a entidade quando autorizada e existente; evento antigo continua legível se o alvo foi desativado/excluído.
6. Estados vazio/carregando/erro, navegação por teclado, contraste e paginação sem carregar o histórico inteiro.

Definir retenção por domínio com responsável, segregação de acesso e política de expurgo/anonimização. Aplicação normalmente insere eventos, mas não os edita; correção de interpretação é outro evento. Medir atraso da outbox, falhas, tamanho e taxa de eventos não mapeados. Definir alertas e procedimento de replay com trilha de auditoria. Alteração de grants e trigger em produção usa usuário de migração, não a conta DML da aplicação.

## 8. Etapa L6 — matriz de testes e aceite

- Unitário: cada evento da matriz vai ao destino correto; evento desconhecido é recusado/encaminhado à trilha explícita de segurança, sem fallback silencioso.
- Sanitização: senha/hash/CPF/JWT/mensagem integral nunca entram em diff ou motivo; tamanhos e conteúdo malformado são recusados.
- MySQL: gravação com commit, rollback, concorrência, FK ausente/exclusão física, autor apagado, UUID duplicado e replay da outbox.
- Migração: fixture antiga com IDs nulos, vínculos irrecuperáveis e ações fora do enum; checkpoint interrompido/reexecutado não duplica nem perde registros.
- Leitura: filtros, ordenação de timestamps iguais, colisão de IDs entre tabelas, cursor, paginação e limites.
- Permissão: anônimo/CLIENTE/GUIA sem acesso administrativo; gestor não lê outro hotel; exportação auditada.
- Playwright: filtros, detalhe e correlação; datas locais/UTC; teclado e estados de erro.
- Operação: queda entre commit e distribuição, worker duplicado, restore de backup e retorno de versão sem perda de eventos novos.

**Aceite final:** novos sucessos de negócio não dependem de `tb_log`; todos os eventos reais têm destino previsto; o histórico antigo é reconciliado e legível; permissões e retenção foram aplicadas; nenhuma informação histórica foi inventada. Só depois considerar eliminar fisicamente a estrutura genérica.
