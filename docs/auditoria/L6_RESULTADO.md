# Relatório final — logs por domínio L0–L6

**Atualização posterior:** o responsável criou sua conta ADMIN real (ID 6) e confirmou o acesso à tela na AWS. A funcionalidade complementar [Arquivo legado](ARQUIVO_LEGADO.md) permite consultar também os 303 registros originais preservados na `tb_log`. Os números e pendências do diagnóstico inicial abaixo são históricos.

Data: **01/12/2026**. Implementação, testes automatizados e publicação concluídos na `branch-Luiz`. A validação pessoal do responsável permanece pendente, incluindo configurar a própria conta ADMIN na AWS: nenhum ADMIN ativo foi encontrado e nenhuma identidade fictícia foi criada em produção.

## Entrega publicada

- Aplicação: [AWS HTTPS](https://44.201.28.10/), [logs administrativos](https://44.201.28.10/#/app/admin/logs), [Swagger](https://44.201.28.10/api-docs/).
- Release ativa: `a8fcdb2a91da653747dd7f93b45464582ec4374e`. Fontes da release: SHA-256 `d3a969e12f914fae5defc838380ebb7d4ed5914efb7a1c1ef6687ef0cc725479`.
- Frontend e backend publicados juntos. As duas rotas de logs constam do Swagger. TLS, assets, saúde, proteção de acesso anônimo e frontend desktop/mobile foram conferidos publicamente, sem erros JavaScript.
- RDS com 48 tabelas e 13 destinos canônicos. Sucessos críticos confirmam junto com o negócio; falha de auditoria reverte a operação. Falhas/negações são aguardadas em transação independente após rollback.
- Sanitização por allowlist na gravação e leitura; sem CPF, senha/hash, JWT/token ou mensagem integral em diffs/motivos novos. Campos textuais recebem só marcador de alteração. Nomes SQL são internos fixos.
- API unificada com cursor composto assinado, filtros estritos, período padrão sete dias/máximo 31 e timeout. ADMIN lê todos os domínios; gestor lê HOTEL/QUARTO/GESTOR apenas com vínculo ativo ao hotel, inclusive no detalhe e correlação.
- Tela com filtros, paginação, São Paulo/UTC, detalhes por teclado, correlação, badge histórico e tratamento de entidade excluída/inativa. Acesso pelo perfil → Logs de auditoria.

## Estado comprovado do legado

Cutover em **01/12/2026 15:50:05.572776 UTC**, máximo `id_log=303`. `write_mode=DOMAIN_ONLY` e `legacy_readonly=1`.

| Classificação no marco | Quantidade |
| --- | ---: |
| Registros históricos importados | 18 |
| Eventos nativos já presentes pela escrita dupla | 7 |
| Preservados exclusivamente no legado | 278 |
| Total classificado | 303 |

Os 278 incluem 274 produtores desconhecidos e quatro cadastros sem ID recuperável. Não houve reconstrução por suposição. As 303 linhas continuam na `tb_log`; a conta da aplicação lê, mas tem INSERT/UPDATE/DELETE negados. O prefixo de 302 linhas anterior à prova conserva SHA-256 `a98e00544921a1008dbb6784b6276a25061c3eb25bad33372f184c424c4739a1`. A linha 303 é a prova de escrita dupla preservada.

Reconciliação final: zero lacunas, fontes/alvos ausentes, divergências, duplicatas e linhas após o marco. Novas tentativas HTTP foram registradas somente no destino setorial. A política temporária L3 foi removida e a ausência foi confirmada no IAM. A publicação final não leu segredo administrativo, não executou migração/GRANT e não criou outra política.

## Testes executados

| Conjunto | Resultado |
| --- | --- |
| Backend unitário/HTTP | **380/380**, 29 suítes |
| Cobertura backend | 84% statements; 78,87% branches; 72,14% funções; 86,60% linhas; mínimos preservados |
| Frontend unitário | **11/11** |
| Playwright com fixtures HTTP, incluindo regressão anterior | **17/17** |
| Playwright com navegador → API → MySQL reais | **2/2**, repetidos com sucesso no pacote Docker final |
| MySQL 8.0 | **69 cenários**: schema 9, contrato/transações 13, transição 15, API/segurança 12, casos adicionais 4 e suíte CI 16 |
| MySQL 8.4 | **21 cenários repetidos**: schema 9 e API/segurança 12 |
| Dependências de produção, npm audit | Zero vulnerabilidades apontadas |
| Build e pacote | TypeScript/Vite, Docker linux/amd64, frontend/API/Swagger e conta SQL restrita aprovados |

A cobertura inclui commit/rollback, falha durável, segundo evento de cadastro de guia, revogação de senha, concorrência, exclusão nativa de autor/entidade, snapshots, replay de UUID após exclusão, vinte mutações concorrentes, rollback aninhado capturado, escrita dupla, interrupção no meio do backfill e retomada, cursor com microssegundos e UUID coincidente entre domínios, isolamento/revogação de gestores, sanitização de dados contaminados e timeout real.

**Outbox/worker: não se aplica.** Foi escolhida gravação síncrona na mesma transação; o replay idempotente do escritor foi testado. Não existe fila de sucessos pendentes.

## Evidências e limites

- Resumo automático: `evidencias/L6-validation.json`.
- MySQL: `L1-schema*.json`, `L2-integracao.json`, `L3-integracao.json`, `L4-integracao*.json`, `L6-edge.json`, `L2-db-jest.json`.
- Backend: `L6-backend-jest.json`. Frontend/Playwright: logs locais `L6-frontend.log`, `L6-playwright-completo.log`, `L6-playwright-real.log` e `L6-playwright-pacote.log`.
- Produção: `L3-finish-rds.json`, `L3-finish-operacao.json`, `L6-release.json`, `L6-final-validation-rds.json`, `L6-public-smoke.json`.
- A primeira publicação passou build/promoção/saúde e parou no diagnóstico por ausência de ADMIN ativo. `L6-publish-rds.json` preserva essa tentativa. Repetiu-se somente o diagnóstico de leitura, sem inventar usuário, JWT ou dados históricos; a recuperação consta em `L6-final-validation-rds.json`.
- As consultas/detalhe/cursor foram conferidos no MySQL 8.4 do RDS em contexto operacional de leitura. **Login real de ADMIN na AWS não foi executado**, pois essa conta não está ativa. O fluxo autenticado completo foi verificado no ambiente fictício com ADMIN e gestor reais daquele banco.
- Testes de restauração integral do snapshot e carga de produção prolongada não foram executados. Os testes de concorrência desta entrega usam dados fictícios. Retenção permanece sem expurgo automático.
- Mercado Pago, cobrança/estorno, reserva comercial, SAC/DeepSeek e demais fluxos futuros continuam fora do produto implementado. O catálogo prevê eventos desses domínios, mas não ativa essas funcionalidades.

## Validação pessoal

Seguir [GUIA_VALIDACAO.md](GUIA_VALIDACAO.md). Ambiente local completo já preparado em **http://127.0.0.1:3005/**, com dados e contas fictícios. Para a AWS, o guia contém a configuração pessoal do primeiro ADMIN ou a promoção auditada de uma conta própria existente, sem informar CPF/senha no chat.

As alterações da refatoração ficam na `branch-Luiz`. A exclusão preexistente de `teste.java` permanece fora dos commits de refatoração; o manifesto inclui o arquivo que continua versionado no remoto. Não é um módulo do runtime.
