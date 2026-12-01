# HospedJá - Checkpoint 3 | CodeSync (Grupo 3)

**Disciplina:** Projeto de Software 2 - UNIUBE  
**Status:** backend e frontend integrados, banco MySQL e hospedagem acadêmica na AWS. **Não habilitado para reservas comerciais ou cobranças reais.**
**Consolidação:** Partes 1, 2, 3 e 4 em um único repositório, 24/10/2026.  
**Equipe:** 5 integrantes (inserir nomes reais).

**Situação atual — 01/12/2026:** [relatório final de auditoria L0–L6](docs/auditoria/L6_RESULTADO.md), [guia de validação local/AWS](docs/auditoria/GUIA_VALIDACAO.md) e [correções F01–F07](docs/correcoes-2026-11-30/CORRECOES.md). Frontend React com cadastro de cliente/guia, login, perfil, catálogo responsivo, rascunhos e tela de logs. No PowerShell com scripts bloqueados, use `npm.cmd`.

**Próximas etapas:** [Mercado Pago permanece somente planejamento](docs/planos/PLANO_MERCADO_PAGO.md), sem SDK/checkout/webhook. A refatoração de logs por domínio foi implementada e publicada conforme [etapas e evidências](docs/auditoria/ETAPAS.md).

**Android — 01/12/2026:** [APK, integração AWS e testes no Moto G60s](docs/mobile/VALIDACAO_ANDROID.md). Build reproduzível com JDK 21/SDK 35, API HTTPS incorporada, CORS nativo configurado e testes físicos/autenticados aprovados. Catálogo real ainda sem hotéis/quartos/guias cadastrados.

**Registro histórico:** [entregas e pendências em 18/11/2026](docs/STATUS_E_PLANO_COMPLETO_2026-11-18.md), incluindo inventário das 40 tabelas. As afirmações datadas sobre frontend/deploy/testes não substituem o estado atual acima.

**Atualização implantada em 16/11/2026:** CPF obrigatório e único, validação dos dígitos de CPF/CNPJ e nova coluna `tb_log.motivo` publicados na EC2/RDS existentes. API e banco conferidos por HTTPS, com 195 testes unitários/HTTP, 16 de integração local e 22 verificações operacionais aprovadas. [Alterações, backup, testes e migração](docs/ATUALIZACOES_2026-11-16.md). O frontend será desenvolvido em etapa posterior.

**Deploy verificado em 29/10/2026:** [API/health](https://44.201.28.10/health) e [Swagger](https://44.201.28.10/api-docs/) disponíveis por HTTPS, com RDS privado, migração aplicada e 19 verificações operacionais aprovadas. Consulte o [registro do deploy e cuidados de operação](docs/DEPLOY_AWS_2026-10-29.md). O PDF de 28/10 é anterior a essa implantação.

**Validação em 28/10/2026:** correções de segurança e integridade aplicadas; API e MySQL 8 executados em Docker. Veja [correções e execução local](docs/CORRECOES_E_DOCKER_2026-10-28.md) e a [avaliação anterior às correções](docs/AVALIACAO_PROJETO_2026-10-28.md).

## Acesso rápido

**Entrega técnica atual:** [PDF final do Checkpoint 3, com identificação e imagens](entrega/HospedJa_Documento_Tecnico_Checkpoint3_2026-11-16.pdf) e [Word editável](entrega/HospedJa_Documento_Tecnico_Checkpoint3_2026-11-16.docx). A seção 14 apresenta dez evidências reais com legendas, data e responsável.

| Documento | Para que serve |
|---|---|
| [Índice da documentação atual](docs/README.md) | Situação comprovada, documentos atuais e registros históricos |
| [Resumo executivo](docs/RESUMO_EXECUTIVO.md) | O que foi feito, o que falta, pontos críticos |
| [Revisão das partes 1–3](docs/REVISAO_GERAL.md) | Auditoria técnica e limites de validação |
| [Matriz RF01–RF35/RNF01–RNF14](docs/MATRIZ_REQUISITOS_CP2.md) | Cobertura dos requisitos originais |
| [Divisão da equipe e backlog](docs/DIVISAO_EQUIPE_E_BACKLOG.md) | Tarefas para abrir como GitHub Issues |
| [Como testar e registrar evidências](docs/TESTES_E_EVIDENCIAS.md) | Passo a passo local, Jest, MySQL e prints |
| [Diagramas](docs/DIAGRAMAS_INTERACAO.md) | Seis diagramas de interação `.drawio` editáveis |
| [Roteiro de apresentação](docs/ROTEIRO_APRESENTACAO_6_MINUTOS.md) | Fala dividida entre os cinco colegas |
| [PDF único](entrega/HospedJa_Checkpoint3_Documento_Unico.pdf) | Relatório consolidado atualizado em 28/10/2026 |
| [Deploy AWS verificado](docs/DEPLOY_AWS_2026-10-29.md) | URL pública, migração, HTTPS, evidências e recuperação |
| [Roteiro AWS](aws/DEPLOY_AWS.md) | Procedimento EC2/RDS e limites de operação |
| [Rotas e perfis](docs/ROTAS_E_PERMISSOES.md) | Contrato HTTP e permissões |

## 1. O que já foi desenvolvido

- SQL MySQL 8 com **48 tabelas**, PK/FK, restrições, índices, seed local e migração aditiva 004 de auditoria.
- API Node.js 22 + Express em camadas `routes → controllers → services → repositories`.
- Cadastro/login/troca de senha; `bcrypt` com limite UTF-8, JWT revogado após troca de senha, Zod 4 e autorização.
- Rotas de usuários, hotéis, quartos, guias, reservas em rascunho, pagamentos administrativos preliminares, ocorrências e revisão humana.
- Auditoria em 13 domínios com sucesso na mesma transação do negócio, rollback obrigatório em falha crítica e falhas/negações em transação independente. `tb_log` preservada somente leitura à aplicação; Winston operacional sanitizado.
- API/tela administrativa de logs com filtros, cursor assinado, detalhe, correlação, São Paulo/UTC e isolamento de hotéis de gestores.
- [Arquivo legado](docs/auditoria/ARQUIVO_LEGADO.md) exclusivo ADMIN, com os 303 registros originais preservados da `tb_log`, incluindo os não mapeados; filtros, contagens e detalhes sanitizados.
- Documentação `/api-docs/` (Swagger) e `/openapi.json`.
- Testes unitários/HTTP (Jest/Supertest), integração opcional MySQL e laboratório TDD didático.
- Dockerfile, Compose, CI GitHub Actions e roteiro AWS (EC2, RDS, SSM/HTTPS).
- **Parte 4:** seis `.drawio`, PDF, roteiro de apresentação e issues/PR para colaboração.

## 2. O que NÃO está pronto

Pesquisa por destino/datas, disponibilidade por período, cotação, reserva confirmada, pagamento/estorno Mercado Pago, regra de pagamento até 7 dias, DeepSeek, SAC por API, penalidades após análise humana e app mobile. Os painéis operacionais completos de hotel/guia/admin continuam futuros; a tela de logs e o arquivo legado estão disponíveis e a aprovação de guias permanece na API/Swagger. Favoritos ficam em memória. O responsável criou sua conta ADMIN real no RDS e confirmou acesso aos logs; o [guia de validação](docs/auditoria/GUIA_VALIDACAO.md) preserva as instruções operacionais.

## 3. Estrutura resumida

```text
src/
  routes/ controllers/ services/ repositories/ middlewares/
  config/ validators/ utils/ docs/openapi.yaml
  app.js server.js
database/       01_schema.sql 02_seed.sql 03_verificacao.sql
tests/          unit/ http/ db/
tdd/            laboratorio didatico Red-Green-Refactor
diagramas/       6 diagramas .drawio + previews .png
entrega/         PDF único para revisão
aws/             roteiro e scripts de implantação
docs/            revisão, backlog, requisitos e apresentação
referencias/     artefatos CP2 fornecidos pela equipe
```

## 4. Requisitos do ambiente

- Node.js **22** (ou superior compatível), npm, Docker + Docker Compose, Git.
- MySQL 8 (via Compose) e cliente opcional DBeaver/MySQL Workbench.
- Nunca versionar `.env`, dados reais ou segredos.

## 5. Rodar a API local com Docker

```bash
node scripts/setup-local-env.js
# Cria .env com segredos aleatórios; preserva um .env que já exista.

docker compose up --build -d --wait
docker compose ps
curl http://localhost:3000/health
```

No primeiro start com volume novo, Compose executa `01_schema.sql` + **seed FICTÍCIO**. Ele **não** deve ser usado para dados reais/produção. `/health` deve responder com JSON `status: ok` e banco acessível. Swagger: `http://localhost:3000/api-docs/`.

Para executar sem Docker, suba MySQL, aplique `database/01_schema.sql` e `database/02_seed.sql` **apenas local**, ajuste `.env`, instale dependências e rode `npm run dev`.

## 6. Testes, cobertura e TDD

```bash
npm ci                    # instalar as versões fixadas no package-lock.json
npm run check
npm run integrity
npm test
npm run test:coverage    # relatório HTML: coverage/index.html
npm run test:tdd:red     # falha intencional para demonstrar Red
npm run test:tdd:green
npm run test:tdd:refactor
npm run test:docker       # testes em Node.js 22 + MySQL 8 isolados
```

**Testes com MySQL real isolado:** siga [docs/TESTES_E_EVIDENCIAS.md](docs/TESTES_E_EVIDENCIAS.md); serviço em `compose.integration.yaml`. Nunca executar contra RDS de produção.

**Nota acadêmica:** `tdd/` foi criado como demonstração **posterior** às implementações das partes anteriores. Novas funcionalidades devem manter histórico real test-first em PRs.

## 7. API REST e perfis

Base URL: `http://localhost:3000/api/v1`. Autenticação: `Authorization: Bearer <JWT>`. Exemplos em `examples/requisicoes.http`.

| Prefixo | Função atual |
|---|---|
| `/auth` | register, register/guide, login, password |
| `/admin/guias` | listagem de pendentes, detalhes, aprovação e reprovação, somente ADMIN |
| `/usuarios` | meu perfil, administração |
| `/hoteis`, `/quartos`, `/guias` | CRUD com autorizações por papel |
| `/reservas` | rascunhos pendentes e cancelamento restrito |
| `/pagamentos` | leitura e criação administrativa preliminar |
| `/ocorrencias` | registro, leitura e análise por ADMIN |

O projeto mantém serviços e validações separados da camada HTTP. `src/docs/openapi.yaml` é a especificação detalhada.

## 8. AWS: operação atual e registros históricos

Frontend/backend atualizados em 30/11/2026 na EC2/RDS existentes, com migração 003 e verificação pública. [Aplicação](https://44.201.28.10/), [Swagger](https://44.201.28.10/api-docs/) e [registro da publicação atual](docs/correcoes-2026-11-30/CORRECOES.md). O [deploy de outubro](docs/DEPLOY_AWS_2026-10-29.md) é histórico. Custos efetivos e restauração completa de backups não foram auditados nesta atualização.

## 9. GitHub: colaboração no repositório existente

O repositório é `https://github.com/luizferraresso/Codesync`. Trabalhe em branch própria e abra PR com evidências; não reinicialize Git nem troque o remoto para seguir os documentos históricos de entrega.

```bash
git switch main
git pull --ff-only
git switch -c feat/nome-da-etapa
```

Mantenha alterações locais preservadas antes de trocar de branch. Os workflows de backend e frontend já existem em `.github/workflows`; resultados de um commit não comprovam publicação de outro. As próximas etapas estão detalhadas nos planos técnicos em `docs/planos/`.

## 10. Entrega para a disciplina

`entrega/HospedJa_Checkpoint3_Documento_Unico.pdf` foi regenerado com os documentos atuais, seis diagramas e transcrições reais de testes/Docker/HTTP, além dos links da CI. Preencher a identificação acadêmica e confirmar se o professor exige capturas adicionais e fontes dos diagramas; veja [geração e conferência do PDF](docs/PDF_UNICO_E_ENTREGA.md). O comunicado oficial prevê documento + artefatos em **PDF único** e apresentação do grupo.

**ProjectLibre/ClickUp:** não incluídos por solicitação da equipe. Isso não elimina eventual exigência oficial de atualização semanal no ProjectLibre; confirmar com o professor.

## 11. Segurança e limitações

- SQL parametrizado, bcrypt e JWT estão presentes, mas dependem de testes executados.
- Sucessos críticos e negócio confirmam juntos; indisponibilidade da auditoria impede sucesso da operação. Falhas são gravadas após rollback em transação independente. Nenhum CPF, senha/hash, token ou mensagem integral entra nos diffs/motivos novos. O legado desconhecido é preservado, sem reconstrução por suposição.
- Não rodar o seed do Compose em RDS ou produção. O bootstrap de administrador para AWS existe em `src/cli/bootstrap-admin.js`.
- Testes locais, Docker, migração e publicação AWS foram revalidados em 30/11/2026. [Resultados e limites da correção](docs/correcoes-2026-11-30/CORRECOES.md); carga, restauração completa e funcionalidades futuras continuam pendentes.

Leia também [CONTRIBUTING.md](CONTRIBUTING.md) e [docs/REVISAO_GERAL.md](docs/REVISAO_GERAL.md) antes de abrir a primeira PR.
