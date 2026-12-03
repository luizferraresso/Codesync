# HospedJá | CodeSync (Grupo 3) — Checkpoint 4 (entrega final)

**Disciplina:** Projeto de Software 2 - UNIUBE  
**Equipe:** CodeSync (Grupo 3)  
**Entrega:** Checkpoint 4, última apresentação do projeto. Os checkpoints 1 a 3 ficam como registro histórico.  
**Status em 03/12/2026:** site (React), aplicativo Android (Capacitor) e API Node.js publicados na AWS (EC2 + RDS MySQL 8.4), versão `main` `4f64f99`. Reserva com pagamento pelo **Checkout Pro do Mercado Pago em modo de teste** (conta vendedora e compradora de teste): **nenhuma cobrança real**. Situação detalhada, publicações e limites conhecidos: **[docs/ESTADO_ATUAL.md](docs/ESTADO_ATUAL.md)**.

**Aplicação:** [https://44.201.28.10/](https://44.201.28.10/) · [Swagger](https://44.201.28.10/api-docs/) · [health](https://44.201.28.10/health) · APK: [validação Android](docs/mobile/VALIDACAO_ANDROID.md). No PowerShell com scripts bloqueados, use `npm.cmd`.

**Registros históricos:** os relatórios datados de outubro e novembro (auditoria L0–L6, correções F01–F07, deploy de 29/10, atualização de 16/11, PDF do Checkpoint 3) continuam em `docs/` e `entrega/` e descrevem o estado de cada etapa; o estado atual é o do documento acima.

## Acesso rápido

**Entrega do Checkpoint 3 (histórica, 16/11/2026):** [PDF do Checkpoint 3, com identificação e imagens](entrega/HospedJa_Documento_Tecnico_Checkpoint3_2026-11-16.pdf) e [Word editável](entrega/HospedJa_Documento_Tecnico_Checkpoint3_2026-11-16.docx). A seção 14 apresenta dez evidências reais com legendas, data e responsável.

| Documento | Para que serve |
|---|---|
| [Estado atual do projeto](docs/ESTADO_ATUAL.md) | Documento oficial da apresentação: funcionalidades, publicações e limites |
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

## 1. O que está funcionando

- **Conta:** cadastro de cliente e guia, login em duas etapas com código de 6 dígitos enviado por e-mail (Amazon SES), perfil, troca e recuperação de senha. Sessões revogadas ao trocar a senha.
- **Catálogo e busca:** hospedagens, quartos e guias aprovados, com fotos, localização, filtros, autocomplete, histórico de pesquisas na conta e disponibilidade por datas.
- **Reservas e pagamento:** total calculado no servidor, Checkout Pro do Mercado Pago (modo de teste), confirmação por consulta ao provedor, detalhe da reserva com linha do tempo e calendário.
- **Passeios com guia:** solicitação, aceite ou recusa do guia e pagamento em reserva própria.
- **Estornos e penalidades:** pedidos de estorno e ocorrências analisados por um ADMIN (decisão humana), com restrições e auditoria.
- **Áreas profissionais:** cadastro de hospedagem em etapas (endereço pelo CEP), ficha do guia, fila de aprovação do ADMIN.
- **Atendimento (SAC):** chatbot com IA (DeepSeek) nas telas logadas, com FAQ local como reserva.
- **Favoritos, modo escuro** (claro, escuro ou do sistema) e **app Android** com o mesmo frontend.
- **Auditoria:** eventos por domínio gravados na mesma transação da operação; tela de logs e arquivo legado só para ADMIN.
- **Qualidade:** API em camadas `routes → controllers → services → repositories`, validação Zod 4, MySQL com 53 tabelas e migrações aditivas, 919 testes Jest/Supertest (cobertura acima de 80 % das linhas), 63 testes do frontend, Playwright, CI no GitHub Actions (API, MySQL, frontend e Android).

## 2. Limites conhecidos

Pagamento só em modo de teste, sem webhook (a confirmação depende de consultar o Mercado Pago), uma única conta recebedora e sem repasse automático para hotéis e guias. A lista completa está em [docs/ESTADO_ATUAL.md](docs/ESTADO_ATUAL.md).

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
| `/auth` | cadastro (cliente e guia), login, código por e-mail (`verify-2fa`), troca e recuperação de senha |
| `/usuarios` | meu perfil e administração |
| `/hoteis`, `/quartos`, `/guias` | catálogo público e manutenção pelos responsáveis |
| `/reservas` | reservas de quarto, checkout, consulta de pagamento e cancelamento |
| `/passeios` | contratação de guia |
| `/pagamentos` | configuração pública, retorno do checkout e consultas autorizadas |
| `/ocorrencias` | registro e análise de ocorrências |
| `/favoritos`, `/pesquisas` | favoritos e histórico de busca da conta |
| `/chatbot` | atendimento (SAC) |
| `/admin` | cadastros, decisões humanas, estornos e auditoria (somente ADMIN) |

O projeto mantém serviços e validações separados da camada HTTP. `src/docs/openapi.yaml` é a especificação detalhada.

## 8. AWS: operação atual

Publicação atual em 03/12/2026 (`4f64f99`) pelo script oficial `docs/planos/p7/deploy-aws-p7.py`, a partir de um checkout limpo, com snapshot do RDS antes de migrações e versão anterior preservada para rollback. Segredos ficam só no SSM Parameter Store. [Aplicação](https://44.201.28.10/), [Swagger](https://44.201.28.10/api-docs/) e o histórico de cada publicação em [docs/ESTADO_ATUAL.md](docs/ESTADO_ATUAL.md). O [deploy de outubro](docs/DEPLOY_AWS_2026-10-29.md) é histórico.

## 9. GitHub: colaboração no repositório existente

O repositório é `https://github.com/luizferraresso/Codesync`. Trabalhe em branch própria e abra PR com evidências; não reinicialize Git nem troque o remoto para seguir os documentos históricos de entrega.

```bash
git switch main
git pull --ff-only
git switch -c feat/nome-da-etapa
```

Mantenha alterações locais preservadas antes de trocar de branch. Os workflows de backend e frontend já existem em `.github/workflows`; resultados de um commit não comprovam publicação de outro. As próximas etapas estão detalhadas nos planos técnicos em `docs/planos/`.

## 10. Entrega para a disciplina

**Checkpoint 4 (entrega final):** o documento oficial é [docs/ESTADO_ATUAL.md](docs/ESTADO_ATUAL.md), com o [roteiro, checklist e plano B da apresentação](docs/APRESENTACAO_03-12.md). O sistema publicado na AWS e o APK são a demonstração.

**Checkpoint 3 (histórico):** `entrega/HospedJa_Checkpoint3_Documento_Unico.pdf` foi regenerado com os documentos atuais, seis diagramas e transcrições reais de testes/Docker/HTTP, além dos links da CI. Preencher a identificação acadêmica e confirmar se o professor exige capturas adicionais e fontes dos diagramas; veja [geração e conferência do PDF](docs/PDF_UNICO_E_ENTREGA.md). O comunicado oficial prevê documento + artefatos em **PDF único** e apresentação do grupo.

**ProjectLibre/ClickUp:** não incluídos por solicitação da equipe. Isso não elimina eventual exigência oficial de atualização semanal no ProjectLibre; confirmar com o professor.

## 11. Segurança e limitações

- SQL parametrizado, bcrypt e JWT estão presentes, mas dependem de testes executados.
- Sucessos críticos e negócio confirmam juntos; indisponibilidade da auditoria impede sucesso da operação. Falhas são gravadas após rollback em transação independente. Nenhum CPF, senha/hash, token ou mensagem integral entra nos diffs/motivos novos. O legado desconhecido é preservado, sem reconstrução por suposição.
- Não rodar o seed do Compose em RDS ou produção. O bootstrap de administrador para AWS existe em `src/cli/bootstrap-admin.js`.
- Testes, migrações e publicação AWS foram revalidados em 03/12/2026 (veja [docs/ESTADO_ATUAL.md](docs/ESTADO_ATUAL.md)); testes de carga e restauração completa de backup continuam fora do recorte.

Leia também [CONTRIBUTING.md](CONTRIBUTING.md) e [docs/REVISAO_GERAL.md](docs/REVISAO_GERAL.md) antes de abrir a primeira PR.
