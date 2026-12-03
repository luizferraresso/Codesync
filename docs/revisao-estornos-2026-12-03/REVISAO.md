# Estornos, penalidades e decisões humanas — 03/12/2026

Implementação **local**, na branch `feat/estornos-punicoes-validacao-humana`, a partir de `60754d7` (PR #26). Não representa publicação. A worktree documental `Codesync`, em `docs/historico-e-apresentacao`, e as demais frentes foram preservadas. Não houve commit dessas alterações, push, PR, merge, migração remota, deploy ou operação financeira real.

## Histórico e requisitos confrontados

- [Inventário dos 109 commits acessíveis](COMMITS.md): 107 na main e dois adicionais da branch do SAC (`d3e4fe0`, `8aa759f`). [Dados completos por commit](commits.json), com arquivos e estatísticas dos diffs. Esses dois commits adicionais não foram incorporados nesta tarefa.
- Todos os commits foram inventariados; a revisão funcional aprofundou os domínios solicitados e suas dependências. Não se declara auditoria linha a linha de todos os arquivos de todas as versões.
- O prompt tinha como última referência `e31d29e`. O fetch confirmou `60754d7`, incluindo pós-reserva e busca com disponibilidade por datas. A premissa antiga de ausência de inventário por período foi corrigida no desenho, preservando o PR #26.
- Conferidos o documento técnico CP2 (DOCX), o fluxo de pagamento/cancelamento e o PDF de ocorrências/punições. As regras comerciais abaixo foram confirmadas pelo responsável na conversa, e não inferidas dos PDFs.
- O contrato do Mercado Pago foi reconferido na documentação oficial de [criação](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/create-refund/post), [consulta específica](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/get-refund/get) e [lista de reembolsos](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/get-refunds/get). O adaptador usa Payments/Preferences, com chave de idempotência persistida; não usa Orders API.

## Regras confirmadas

Estorno total ao cliente, solicitado pelo titular ou profissional do próprio serviço e autorizado por ADMIN ativo. O ADMIN também pode registrar uma providência administrativa. Hotel e passeio continuam pagamentos independentes. Cancelamento da reserva e liberação do dia do guia somente depois de confirmação financeira do provedor. Não foram criados percentuais, multas, prazos comerciais ou estornos automáticos.

Advertência não bloqueia. Suspensão tem término futuro escolhido pelo ADMIN; suspensão e bloqueio impedem novas contratações/publicações somente do alvo. Login, consultas e reservas existentes são preservados. Um ADMIN humano decide, sem julgar caso próprio; revogação exige motivo. Analisar como PROCEDENTE e aplicar uma pena são operações separadas. SAC/IA não recebem poder financeiro ou disciplinar.

## Achados e tratamento

| Prioridade | Achado na base/histórico | Tratamento nesta branch |
| --- | --- | --- |
| Alta | `ESTORNADO` existia sem serviço de devolução | Intenção durável, autorização ADMIN, adaptador real e conciliação; testes usam somente simulação |
| Alta | Análise humana sobrescrevia o último texto, sem versão própria | Histórico imutável de decisões, versão esperada, concorrência serializada e reenvio idempotente |
| Alta | `CLIENTE` aceitava qualquer linha de usuário como alvo | Criação e aplicação conferem perfil CLIENTE; ADMIN não é punido por esse atalho |
| Alta | Aprovação tardia podia confirmar reserva depois de perder disponibilidade ou durante uma restrição | Registra o dinheiro e sinaliza `requer_revisao`, sem confirmar o serviço; administração pode encaminhar estorno |
| Alta | Última tentativa podia ser diferente da cobrança efetivamente aprovada | Pedido seleciona a transação aprovada correta; consulta exibe pagamento liquidado; cobranças múltiplas exigem conciliação |
| Alta | Penalidades só estavam modeladas no schema | Aplicação/revogação transacionais vinculadas a decisão humana, sem efeito retroativo sobre legado |
| Média | Status genérico poderia ser confundido com efeito disciplinar | Restrições independentes de status/editorial; vigência temporal e sobreposições preservadas |
| Média | Novas escritas precisavam de permissões operacionais | Preflight e P7 exigem escrita nas tabelas novas e em ocorrência/penalidade |
| Média | Novo atalho de estorno apareceu inicialmente em reservas profissionais não pagas | Corrigido para aparecer somente nas pagas; reexecutados os cenários afetados |

## Consistência e estados

Ocorrência nasce ABERTA. Cada análise grava versão, autoria, resultado, texto e horário do servidor. Uma decisão PROCEDENTE autoriza uma aplicação explícita; `UNIQUE(id_decisao)` impede pena duplicada. Decisões em uso por penalidade vigente não podem ser sobrescritas. Revogar conserva o registro e libera apenas o efeito daquela pena.

Restrições consideram somente penas com decisão humana válida. Advertências e penas legadas sem `id_decisao` não restringem. Suspensão vencida é apresentada como CUMPRIDA por cálculo, sem depender de job e sem reescrever status administrativo/editorial. Não há atualização automática fictícia de registros legados.

Pedido de estorno: `SOLICITADA → APROVADA/RECUSADA`. Execução: `PENDENTE → PROCESSANDO → CONFIRMADA`, ou `RESULTADO_DESCONHECIDO`, `FALHA`, `CONCILIACAO_NECESSARIA`. A intenção e sua chave são persistidas antes da rede. Há uma intenção por pagamento; chamadas simultâneas usam lease e token da tentativa. Uma nova chave de navegador não abre outra devolução.

Chamadas ao provedor ocorrem fora de transação SQL. A confirmação reconsulta pagamento e recurso de refund e confere identidade, referência, valor, moeda e contexto de recebimento. Devolução parcial preexistente ou recursos divergentes não são tratados como estorno total. Timeout, resposta perdida e falha HTTP ambígua não provam ausência de efeito externo.

Confirmação total atualiza pagamento, reserva, históricos, contratação do passeio e auditoria na mesma transação local. Não incrementa `quantidade_disponivel`: disponibilidade é calculada por período. Uma falha local posterior ao refund não desfaz dinheiro; a intenção continua recuperável. Nenhuma resposta afirma que o crédito já entrou na fatura ou no banco.

Ordem dos locks: barreira de workflow → ator → tipo de quarto ou guia → reserva → contratação/pagamento/intenção, conforme o caminho. Operações de contratação/publicação compartilham a barreira; decisões disciplinares usam bloqueio exclusivo. Isso evita a corrida entre aplicar a pena e contratar. A barreira global é uma escolha conservadora para este porte; pode limitar vazão em escala maior.

Filtros e verificações cobrem catálogo, detalhe direto, fotos públicas, favoritos, consulta do SAC, cotação, criação de reserva, checkout, solicitação e aceite de passeio. A conta continua acessível e uma pena não cancela automaticamente reservas pagas. Editar rascunho não equivale a publicar; envio/aprovação continuam bloqueados para o recurso restrito.

## Operação e recuperação administrativa

1. No perfil ADMIN, abrir **Decisões humanas e estornos**. Conferir reserva, motivo e total; registrar justificativa e autorizar ou recusar.
2. Autorizar não chama refund. Usar **Executar ou retomar estorno total** para enviar a intenção já persistida.
3. Em resultado desconhecido, usar **Conciliar com o provedor**. Essa ação apenas consulta os recursos externos e pode concluir o estado local, sem enviar novo refund.
4. Se o processo caiu em PROCESSANDO, aguardar o lease de dois minutos. Outro ADMIN ativo pode retomar pelo mesmo pedido. A chave existente deve ser preservada; não apagar nem recriar a intenção.
5. Em CONCILIACAO_NECESSARIA, não há novo envio pela interface. Consultar os recursos e resolver a divergência financeira por procedimento autorizado; não marcar confirmação manualmente sem comprovação do provedor.
6. Pagamento recebido com reserva em revisão pode ser encaminhado ao estorno pelo ADMIN. O cliente não precisa estar ativo nem voltar a abrir o app para a administração concluir a devolução.

As mesmas ações estão no OpenAPI: `POST /admin/estornos/:id/executar` e `POST /admin/estornos/:id/conciliar`. O detalhe administrativo traz histórico de estados/autores; os DTOs não entregam token, chave do provedor, IDs financeiros externos ou contato privado de passeio. A interface permite consultar o próprio estado disciplinar e abrir relato de revisão; não revoga automaticamente.

## Migração, GRANTs e publicação

- Migração aditiva `007_human_decisions_refunds.js`; o número 006 foi evitado por estar citado no plano de repasses. Não foi alterada migração anteriormente aplicada.
- Evolui `tb_ocorrencia` e `tb_penalidade`; acrescenta sinalização financeira à reserva. Novas tabelas: `tb_workflow_control`, `tb_ocorrencia_analise`, `tb_estorno`, `tb_estorno_historico`. Dados existentes não ganham autoria/decisão inventadas.
- `scripts/migrate.js` chama a migração. Testados schema novo, upgrade de estrutura legada isolada, repetição da migração, unicidade, concorrência e rollback.
- Preflight bloqueia release sem o schema 007 e exige GRANTs. P7 foi atualizado com as tabelas novas e as escritas em `tb_ocorrencia`/`tb_penalidade`. Isso prepara a publicação; não executa concessões remotas.
- Para eventual publicação: autorização específica, snapshot, migração aditiva, GRANTs e verificações. Preservar explicitamente `HOSPEDJA_PAYMENTS_ENABLED`, `HOSPEDJA_MP_LIVE_MODE` e `HOSPEDJA_MP_COLLECTOR_ID`. Infraestrutura não foi alterada.

## Validação desta entrega

Resultados finais registrados em [VALIDACAO.json](VALIDACAO.json). Os testes usam dados fictícios locais, MySQL 8.4 descartável e provedor financeiro simulado. Referências históricas de qualidade não foram usadas como prova de execução atual.

- Base antes das mudanças: 57 suítes, 873 testes API aprovados.
- Testes API/HTTP e cobertura: 59 suítes e **898 testes aprovados** em `npm run test:coverage`. Statements 81,81%, lines 83,56%, branches 74,88%, functions 76,87%; limites Jest preservados (80% statements/lines, 70% branches, 65% functions).
- Banco: **85 testes aprovados**, em dez suítes, com `npm run test:db`, `RUN_DB_TESTS=1`, `DB_PORT=3311`, `WORKFLOW_ISOLATED_MYSQL_PORT=3311` e `WORKFLOW_ISOLATED_MYSQL_PASSWORD` (senha do container descartável, fora do repositório). Inclui 41 cenários de workflow e um upgrade específico, além das regressões existentes.
- Frontend: **63 unitários aprovados**, TypeScript/build aprovado e **30 cenários finais Playwright aprovados** após build, incluindo solicitação, decisão humana separada da pena, revogação, conciliação, privacidade, teclado, axe e layout 360/1280 px nos dois temas.
- Regressão completa do navegador: 169 casos, inicialmente 165 aprovados e quatro falhas do novo atalho em reservas profissionais não pagas. A condição foi corrigida e os 30 casos de pós-reserva/workflow foram reexecutados; consultar o resultado final no JSON.
- `npm run test:deploy`: 11 cenários aprovados em container Bash, sem AWS real. `check`, `integrity` e checksums executados. `docs:check` não existe nesta base.

## Limites práticos

- Não houve teste com API financeira real, cartão, saldo, e-mail, IA paga ou dados de produção. A compatibilidade do adaptador foi conferida documentalmente e por simulação, não por refund financeiro real.
- Recuperação é administrativa explícita; não há worker periódico ou webhook novo. Pedidos aprovados precisam de execução/retomada operacional. As filas atuais mostram até 100 registros.
- Devolução parcial, cobrança múltipla, contestação e divergência de recursos exigem conciliação; não são resolvidas com devolução automática em lote.
- Nenhum APK foi recompilado/instalado nesta entrega. O frontend foi validado no Chrome local, nos dois temas. O build manteve avisos sobre tamanho do bundle/imports do Capacitor.
- A documentação da publicação anterior está preservada em [ESTADO_ATUAL_60754d7.md](ESTADO_ATUAL_60754d7.md) e [ROTAS_E_PERMISSOES_60754d7.md](ROTAS_E_PERMISSOES_60754d7.md). Esses registros não afirmam que esta branch está publicada.
