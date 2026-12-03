# Correções da revisão F01–F07

**Data: 30/11/2026, horário de Brasília.** Base local `main@4bf4939` com alterações desta entrega; relatório de diagnóstico anterior preservado em `../revisao-2026-11-30/`.

## Resultado por item

| Item | Correção aplicada e evidência |
| --- | --- |
| F01 | Preflight agora exige `tb_guia.motivo_reprovacao` e interrompe a promoção antes dos status/health. Testes unitários e cenário MySQL com schema do commit anterior passaram. |
| F02 | Migração 003 aplicada ao RDS e frontend/backend corrigidos publicados na EC2 existente. Página inicial e bundle servidos por HTTPS; contrato e rota nova de guias disponíveis. Deploy agora valida frontend/rotas antes da promoção. |
| F03 | Menu desktop fixo no topo, com espaço reservado no layout. Espaçamento antigo duplicado removido. Testes confirmam menu visível e sem sobreposição do perfil. |
| F04 | Revalidação ao entrar nos catálogos, retomar a aba/janela e por botão de atualização. Guia aprovado aparece ao retornar ao catálogo na mesma sessão, sem recarregar toda a página. |
| F05 | Manifesto regenerado ao final da entrega. Verificador também detecta arquivos novos sem entrada e exclui somente evidências de execução mutáveis; fontes e relatórios continuam conferidos. CI de backend passa a verificar checksums. |
| F06 | Arquivo local ignorado `frontend/.env.local` ajustado para `http://127.0.0.1:3001`; template e documentação orientam APIs locais. Configuração resolvida do Vite conferida. |
| F07 | Novo estado atual, índice/README atualizados e documentos antigos identificados como históricos. Cadastro público de guia documentado no OpenAPI. Limites do produto e da auditoria mantidos explícitos; próximos recursos somente planejados. |

As funcionalidades comerciais ausentes não foram simuladas nem declaradas concluídas. Esta correção de F07 trata o escopo e a documentação, conforme a solicitação de deixar pagamentos e logs por domínio para execução futura.

## Validação executada

| Verificação | Resultado | Evidência local |
| --- | --- | --- |
| Backend | 229/229, 21 suítes | `evidencias/backend-jest.json`, `backend.log` |
| Frontend unitário | 7/7 | `evidencias/frontend-unit.log` |
| Navegador, API simulada | 12/12, incluindo 2 novas regressões | `evidencias/frontend-e2e.log` |
| Navegador, API e banco reais | 23/23 | `evidencias/fullstack-real.json` e capturas |
| Schema antigo → migração 003 → repetição | 4/4, ausência da 003 bloqueada | `evidencias/migration-real.json` |
| Deploy simulado | 8/8, incluindo frontend ausente | `evidencias/deploy.log` |
| Sintaxe e integridade | Sem erros; 44 módulos, 120 imports e 40 tabelas | Saída da execução local |
| Compilação e imagem | TypeScript, Vite e Docker aprovados | `evidencias/frontend-build.log`, `docker-demo.log` |
| Release HTTP local e pública | Frontend, bundle, health, Swagger, contratos e acesso privado corretos | `scripts/check-release-http.js`, `evidencias/aws-publico.json` |
| Navegador AWS | Desktop/celular, API real, sem erro de página e sem gravar dados de teste | `evidencias/aws-browser.json` e capturas AWS |
| Manifesto final | Conferir `evidencias/checksums.txt`; fontes/relatórios e arquivos novos validados | `npm.cmd run checksums` |

Os testes novos do backend verificam o preflight, a completude HTTP de uma release e o manifesto. A verificação do schema legado usa outro banco local, sem modificar `hospedja`. Os testes completos de navegador gravam apenas no banco fictício da demonstração, em 3309. O teste de limite de login retorna 429 propositalmente; a API local foi reiniciada ao terminar para liberar o uso manual.

## Publicação AWS concluída

- EC2 existente `i-04224fefd180258c6`, IP `44.201.28.10`; RDS existente `hospedja-db`. Nenhuma nova EC2/RDS foi criada.
- Snapshot `hospedja-pre-fixes-20261130` disponível antes da alteração.
- Fontes empacotadas sem `.env`, segredos, dependências ou dados; SHA-256 `308d8b270720fc87322a6ecef55f5f4e98a142ebc0677cd3b60192d15dced383`.
- Release isolada: `/opt/hospedja-releases/correcoes-308d8b270720fc87`.
- Revisão da release: `4cc56060560d6235e3e5fe79168519dc2eb7e5fb`. Esse identificador é do pacote de release, não um merge enviado à `main` do GitHub.
- Segredo administrativo do RDS lido somente em memória na EC2 para o contêiner de migração. Permissão temporária restrita ao segredo exato, com expiração, removida ao terminar; usuário permanente da aplicação permanece sem ALTER.
- Migração aditiva `003_motivo_reprovacao_guia` executada; nenhum seed de demonstração foi aplicado ao RDS.
- Candidato validado antes da troca; contêiner anterior preservado e parado: `hospedja-api-previous-20261201024726-2671215` (nome usa UTC da EC2).
- Backup privado da configuração em `/var/backups/hospedja/fixes-308d8b270720fc87/`. Contém segredos operacionais e deve permanecer privado na EC2.
- Schema final, TLSv1.3, renovação do certificado, Nginx e usuário `node` conferidos em `evidencias/aws-final.json`.

URLs verificadas: [aplicação](https://44.201.28.10/), [login](https://44.201.28.10/#/login), [health](https://44.201.28.10/health) e [Swagger](https://44.201.28.10/api-docs/). `/` passou de 404 para 200 HTML; a nova rota privada passou de 404 para 401 sem token, como previsto. Catálogos continuam vazios conforme os dados existentes no RDS.

As chamadas de validação pública foram somente de leitura, sem desativar TLS. Operações autenticadas de cadastro/perfil/reserva/guia foram revalidadas localmente com persistência real. Não houve teste de carga, cobrança real ou restauração completa do snapshot.

## Ações manuais

Para estas correções, a autenticação AWS solicitada ao responsável já foi concluída e a implantação terminou; não é necessário executar outra migração nem alterar permissões manualmente. Não use as contas fictícias locais na AWS.

Para testar localmente:

```powershell
Set-Location -LiteralPath 'C:\Arquivos de Aula\Codesync\Codesync'
docker compose -f docs/revisao-2026-11-30/compose.local.yaml up --build -d --wait
npm.cmd run web:dev
```

Aplicação pronta em `http://127.0.0.1:3001/`; Vite em 5173 encaminha à mesma API local. Cliente fictício: `cliente@hospedja.example` / `Cliente#CP3_2026!`. Banco local: host 127.0.0.1, porta 3309, banco hospedja. Consulte o roteiro anterior para as consultas SQL de demonstração.

Antes de compartilhar código pelo GitHub, revisar e versionar as alterações locais em branch/PR da equipe. A exclusão local preexistente de `teste.java` foi preservada e não entrou no pacote da release. Os resultados transitórios em `evidencias/` não fazem parte do manifesto; os logs `.log` também são ignorados pelo Git, mas continuam disponíveis nesta máquina.

As futuras ações manuais de conta/credenciais Mercado Pago e privilégios das novas tabelas estão descritas nos planos; não são pendências para usar a correção atual.

## Planos entregues

[Índice dos planos técnicos](../PLANOS_TECNICOS_PROXIMAS_ETAPAS.md):

- [Mercado Pago](../planos/PLANO_MERCADO_PAGO.md): dependências comerciais, SDK, credenciais, preferência, checkout, webhook, retorno, estados, testes e rollout.
- [Logs por domínio](../planos/PLANO_LOGS_POR_DOMINIO.md): oito tabelas existentes, domínios sem tabela, contrato/eventos, transações/outbox, backfill e depreciação segura de `tb_log`, consultas, API e tela.

Nenhuma dessas duas funcionalidades futuras foi implementada nesta entrega.
