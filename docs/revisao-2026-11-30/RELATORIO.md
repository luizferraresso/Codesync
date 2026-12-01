# Revisão técnica do HospedJá / CodeSync

**Data:** 30/11/2026, horário de Brasília. **Versão revisada:** `main`, commit `4bf4939`. **Pasta:** `C:\Arquivos de Aula\Codesync\Codesync`.

## 1. Parecer

O projeto contém backend, frontend, banco relacional e arquivos de implantação na AWS. A versão atual funciona localmente nos fluxos de cadastro, autenticação, perfil, catálogo e rascunhos de reserva. A integração foi exercitada com navegador, API e MySQL reais, sem interceptar requisições nesses testes adicionais.

**O produto completo ainda não está concluído e a versão atual não está publicada integralmente na AWS.** Na hospedagem pública, a API e o banco responderam ao health, mas a página inicial retornou 404 e a nova rota administrativa não existe. A reserva atual continua sendo um rascunho: não contrata quarto, não bloqueia disponibilidade nem efetua cobrança.

As suítes existentes passaram. A revisão acrescentou cenários que revelaram falhas no preflight de migração e na experiência do frontend. Não foram alteradas as regras da aplicação para esconder essas falhas. As adições desta revisão são relatório, evidências, scripts de reprodução e um Compose de demonstração isolado. A exclusão local preexistente de `teste.java` foi preservada.

## 2. Resultados executados

| Verificação | Resultado | Evidência |
| --- | --- | --- |
| Sintaxe do backend | 44 arquivos, zero erros | `evidencias/sintaxe.log` |
| Integridade estrutural | 44 módulos, 120 imports, 40 tabelas, zero problemas | `evidencias/integridade.log` |
| Backend unitário/HTTP | **220/220**, 18 suítes | `evidencias/backend-jest.json` |
| Cobertura do backend | Linhas 90,48%; branches 83,57%; funções 77,01%; statements 88,24% | `evidencias/cobertura-resumo.json` |
| Frontend unitário | **7/7** | `evidencias/frontend-unit.log` |
| TypeScript e build Vite | Aprovados, local e na imagem Docker | `evidencias/frontend-build.log`, `evidencias/docker-demo.log` |
| Navegador da suíte existente | **10/10**, API interceptada | `evidencias/frontend-e2e-concluido.log` |
| Integração com MySQL 8.0.46 | **16/16**, 3 suítes, banco isolado | `evidencias/docker-integracao.log` |
| Integração com MySQL 8.4.13 | **16/16**, 3 suítes, banco isolado | `evidencias/docker-mysql84.log` |
| Build da imagem final | Aprovado; processo como `uid=1000(node)` | `evidencias/docker-demo.log` |
| Cenários adicionais com frontend/API/banco reais | **21 aprovados e 2 falhas**, 23 cenários | `evidencias/fullstack-real.json` |
| Migração do schema anterior e preflight | **3 aprovados e 1 falha**, 4 cenários | `evidencias/migration-real.json` |
| Simulações do deploy | **7/7**, incluindo rollback | `evidencias/deploy-simulacoes.log` |
| Laboratório TDD | GREEN 4/4 e REFACTOR 4/4; RED falhou nos 4 casos, como previsto | Logs Docker e `evidencias/tdd-red-esperado.log` |
| npm audit backend de execução | Zero vulnerabilidades reportadas | `evidencias/npm-audit-backend.json` |
| npm audit frontend, incluindo desenvolvimento | Zero vulnerabilidades reportadas | `evidencias/npm-audit-frontend.json` |
| Busca limitada por segredos | 246 arquivos rastreados, sem `.env` real, chaves AWS, chave privada PEM ou JWT literal detectados | `evidencias/segredos-padroes.json` |
| Manifesto da entrega | **Falhou: 16 divergências em 236 arquivos** | `evidencias/checksums.log` |
| Hospedagem pública | 11 consultas HTTP; divergências na página inicial e na nova rota administrativa | `evidencias/aws-publico.json` |

Os 16 testes de banco são os mesmos executados nas duas versões do MySQL; não representam 32 casos distintos. As execuções repetidas dos 220 testes durante o pipeline Docker também não aumentam a quantidade de casos. A cobertura acima se refere à suíte local do backend. Não é cobertura do produto completo nem do navegador.

O [inventário completo](INVENTARIO_TESTES.md) lista os nomes e resultados dos testes do backend, frontend, banco, integração adicional, migração, deploy e laboratório. O PDF reúne este relatório e o inventário. Logs ignorados pelo `.gitignore` continuam presentes localmente nesta pasta.

## 3. Arquitetura e ambientes

```text
Navegador → React / React Router → /api/v1 → Express
                                             ↓
                                serviços → SQL parametrizado
                                             ↓
                                 MySQL + históricos + tb_log

AWS documentada: HTTPS → Nginx → Docker/EC2 → RDS privado
```

| Camada | Presente no projeto | Verificação desta revisão |
| --- | --- | --- |
| Backend | Node.js, Express, Zod, JWT, bcrypt, mysql2; separação entre rotas, controllers, services e repositories | Sintaxe, integridade, unitários, HTTP, cobertura, integração e execução na imagem |
| Frontend | React, TypeScript, Vite, Tailwind, rotas, sessão e transporte HTTP | Compilação, testes unitários, navegador com API simulada e integração com API real |
| Banco | 40 tabelas InnoDB; schema, seed fictício, 3 migrações e consultas de verificação | 40 PKs, 14 UNIQUE, 68 FKs e 35 CHECKs conferidos no banco local real |
| AWS | Script EC2, parâmetros SSM, certificado CA RDS, preflight, candidato e rollback; workflows de CI | Scripts revisados, 7 simulações, MySQL 8.4 local e consultas públicas HTTPS |

Ambiente de execução: Windows/PowerShell, Node local `24.22.1`, npm `11.19.1`; imagem da API com Node `22.23.5`. O banco de demonstração usa MySQL `8.0.46`; a compatibilidade adicional foi exercitada em `8.4.13`. A versão documentada anteriormente para o RDS é `8.4.11`; sua versão atual não foi reinspecionada.

A demonstração criada nesta revisão utiliza `127.0.0.1:3001` para frontend/API e `127.0.0.1:3309` para o MySQL. Os serviços existentes nas portas 3000/3307 foram preservados. Os bancos temporários de integração foram parados ao terminar; o volume da demonstração foi mantido para consulta e uso manual.

## 4. Backend: o que foi comprovado

Cadastro de clientes e guias, login, autorização por perfil, consulta e edição do próprio perfil, troca de senha com revogação de JWT, catálogos públicos, administração de guias, reservas preliminares, pagamentos administrativos preliminares, ocorrências e auditoria possuem implementação e testes.

Os testes de banco exercitaram CPF obrigatório e único, dígitos de CPF/CNPJ, integridade referencial nos cenários cobertos, persistência do hash bcrypt, auditoria e transações. A regressão de concorrência confirmou que cancelamento anterior impede um pagamento atrasado e que um pagamento existente impede cancelar o rascunho. A troca de senha invalidou a sessão antiga e permitiu novo login.

Na integração adicional, o navegador criou cliente e guia pelo formulário, alterou perfil e senha e criou/cancelou rascunho. Consultas SQL confirmaram o estado persistido. A API aprovou e reprovou guias, exigiu justificativa, bloqueou uma segunda decisão e registrou a reprovação na auditoria. A listagem pública omitiu os campos de contato do guia testado. Nenhum erro JavaScript de página nem resposta 5xx da API foi observado na execução final.

O limite de autenticação retornou 429 quando excedido. Uma repetição inicial do roteiro dentro da mesma janela atingiu esse limite; essa execução foi preservada em `fullstack-repeticao-limite429.*`. A API da demonstração foi reiniciada e os testes finais foram executados com o contador limpo. Esse reinício não alterou o banco.

## 5. Frontend: o que foi comprovado

Os testes existentes cobrem cadastro e conflito, login, proteção de rotas, perfil, logout, catálogo, favoritos, indisponibilidade, rascunho/cancelamento, expiração e troca de senha. Eles interceptam a API; a revisão acrescentou o roteiro `fullstack-real.cjs` para testar a aplicação contra serviços e banco reais.

As telas de catálogo, perfil, cadastro de guia e reservas não apresentaram rolagem horizontal nos cenários de 320, 390 e 1440 pixels. Isso não equivale a uma auditoria completa de acessibilidade ou a cobertura de todos os aparelhos. A falha de posicionamento do menu desktop está descrita abaixo.

As capturas em `evidencias/` usam dados fictícios persistidos no banco local. Fotos de hospedagem continuam como ilustrações; as tabelas de mídia existentes não significam que o catálogo integrado já forneça fotos reais. Favoritos permanecem em memória da sessão.

## 6. Achados e prioridades

### F01 — Alta: preflight permite atualizar um banco sem a migração 003

**Origem:** `scripts/preflight-deploy.js` verifica as migrações antigas e os status básicos, mas não verifica `tb_guia.motivo_reprovacao`. `aws/deploy-ec2.sh` depende desse preflight e do health, que executa apenas `SELECT 1`.

**Reprodução real:** criou-se um banco separado usando o schema do commit anterior `1a66bb2`. A coluna nova não existia, mas o preflight retornou sucesso. Em seguida, o runner aplicou a migração 003 e uma segunda execução passou sem alterações duplicadas.

**Impacto:** uma versão pode ser promovida com schema incompleto; aprovação/reprovação atualiza essa coluna e pode falhar. **Correção indicada:** exigir a coluna no preflight, incluir um teste real desse cenário e aplicar a migração com usuário autorizado antes de promover a nova versão.

### F02 — Alta para a entrega hospedada: AWS não serve a versão atual completa

`https://44.201.28.10/` retornou 404 JSON. `/api/v1/admin/guias/pendentes`, sem token, retornou 404, enquanto a versão local retorna 401. O OpenAPI publicado não documenta o novo cadastro de guia. Health, Swagger e catálogos responderam 200; as listagens de hotéis, quartos e guias estavam vazias.

**Impacto:** a interface completa e a nova administração de guias não podem ser demonstradas nessa URL pública. **Próximo passo:** corrigir F01, conferir schema/backup remoto, homologar e realizar uma implantação específica da nova imagem. Nenhuma implantação foi feita nesta revisão.

### F03 — Média: navegação desktop fica fora da área visível

**Origem:** `frontend/src/App.tsx` renderiza o menu depois do conteúdo; `BottomNav.tsx` usa `md:sticky`. Na página de catálogo em viewport 1440×900, o menu começou em `y=1100`, com altura 59. É necessário rolar para encontrá-lo.

**Correção indicada:** ajustar a posição do menu no layout desktop e acrescentar um teste de visibilidade da navegação no viewport. Os testes antigos de responsividade verificavam principalmente ausência de rolagem horizontal e não detectavam esse problema.

### F04 — Média: catálogo não atualiza após aprovação na mesma sessão

**Origem:** `frontend/src/context/CatalogContext.tsx` carrega dados ao iniciar, trocar usuário ou repetir uma consulta com erro. Navegar novamente para guias não atualiza a lista que já está em memória.

**Reprodução real:** após cadastrar e aprovar um guia, a API o devolveu, mas a tela da mesma sessão não o mostrou. Após recarregar a página, o perfil apareceu. **Correção indicada:** fornecer atualização explícita ou revalidar ao voltar à tela, com teste de aprovação seguida de consulta.

### F05 — Média: manifesto da entrega está desatualizado

`node scripts/checksums.js` apontou 16 divergências, incluindo schema, frontend, autenticação e migrações. Não é prova de corrupção: as divergências coincidem com arquivos modificados nos commits recebidos. O manifesto também não comprova arquivos novos que ainda não estejam enumerados.

**Correção indicada:** revisar a versão final e regenerar o manifesto e os artefatos da entrega. Não foi regravado o manifesto original durante a auditoria.

### F06 — Atenção de ambiente: Vite local está direcionado à AWS

O arquivo local ignorado `frontend/.env.local` contém `API_PROXY_TARGET=https://44.201.28.10`. Assim, iniciar `npm run web:dev` com a configuração atual encaminha operações ao ambiente remoto e as novas rotas não estarão disponíveis nele.

**Orientação:** para os testes deste relatório, use a demonstração na porta 3001. Para desenvolvimento em Vite, ajuste o alvo para a API local conforme o roteiro abaixo.

### F07 — Limites de produto e documentação

Não estão completos: disponibilidade por período, seleção/vínculo de quarto na reserva, cotação e confirmação comercial, Mercado Pago e estorno, regra de sete dias, contratação/avaliação de guias, SAC/DeepSeek, painéis de hotel/guia/admin, recuperação por e-mail e 2FA. Há telas de indisponibilidade para várias dessas funções. A aprovação administrativa nova existe na API, sem painel administrativo integrado.

A auditoria de gravações é best-effort: erro ao persistir log é registrado, mas não desfaz a operação de negócio. Logs específicos por entidade modelados no schema não são todos preenchidos automaticamente. Documentos antigos mencionam frontend ainda móvel, sem cadastro de guia ou sem build Docker verificado; são históricos e não representam o estado completo desta revisão.

## 7. AWS: evidência atual e limites

| Consulta pública | Retorno |
| --- | --- |
| HTTPS `/health` | 200; `status: ok`, consulta de banco pelo backend |
| HTTPS `/api-docs/` e `/openapi.json` | 200 |
| HTTPS `/api/v1/hoteis`, `/quartos`, `/guias` | 200, listas vazias |
| HTTPS `/api/v1/usuarios/me`, sem token | 401 |
| HTTPS `/api/v1/hoteis?limit=101` | 422 |
| HTTP `/health` | 308 para HTTPS |
| HTTPS `/` | 404; frontend não servido |
| HTTPS `/api/v1/admin/guias/pendentes`, sem token | 404; difere da versão local |

O HTTPS foi verificado sem desabilitar a validação de certificado. As consultas públicas foram somente de leitura. O health comprova conectividade da aplicação com seu banco naquele momento; não comprova por si só versão do RDS, esquema completo, backups ou configuração de rede.

A tentativa de utilizar a sessão AWS já existente retornou: **“Your session has expired. Please reauthenticate using 'aws login'.”** Por isso, não foi possível reinspecionar EC2/RDS por dentro, confirmar Security Groups, IAM, SSM, snapshot, retenção, renovação do certificado, logs remotos, versão implantada ou custos. A arquitetura privada e os controles descritos nos documentos de outubro/novembro são evidência histórica, não certificação atual desses itens.

Os 7 testes de deploy usam comandos simulados, sem AWS real. A integração MySQL 8.4 ocorreu em contêiner local. Não foram executados seed, alteração de schema, testes de gravação nem rollback em produção. Também não foram feitos teste de carga, pentest, restauração de backup, auditoria completa de acessibilidade ou disparos para Mercado Pago/DeepSeek, que não estão integrados.

## 8. Abrir a aplicação e testar você mesmo

Abra um terminal PowerShell no VS Code. A raiz do repositório é a pasta interna `Codesync\Codesync`:

```powershell
Set-Location -LiteralPath 'C:\Arquivos de Aula\Codesync\Codesync'
$demoCompose = 'docs/revisao-2026-11-30/compose.local.yaml'
docker compose -f $demoCompose up --build -d --wait
docker compose -f $demoCompose ps
```

O Docker Desktop deve estar iniciado. O Compose da revisão cria seu próprio volume, com schema e dados fictícios no primeiro início. Ele não usa o RDS nem o banco local já existente nas portas 3000/3307. O volume é persistente: reiniciar não reaplica o seed.

| Acesso local | Endereço |
| --- | --- |
| Aplicação | [http://127.0.0.1:3001/](http://127.0.0.1:3001/) |
| Login | [http://127.0.0.1:3001/#/login](http://127.0.0.1:3001/#/login) |
| Catálogo | [http://127.0.0.1:3001/#/app/home](http://127.0.0.1:3001/#/app/home) |
| Cadastro de guia | [http://127.0.0.1:3001/#/register/guia](http://127.0.0.1:3001/#/register/guia) |
| Saúde/API/banco | [http://127.0.0.1:3001/health](http://127.0.0.1:3001/health) |
| Swagger | [http://127.0.0.1:3001/api-docs/](http://127.0.0.1:3001/api-docs/) |

Contas fictícias do seed, exclusivamente para essa demonstração:

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Cliente | `cliente@hospedja.example` | `Cliente#CP3_2026!` |
| Administrador | `admin@hospedja.example` | `Admin#CP3_2026!` |
| Gestor | `gestor@hospedja.example` | `Gestor#CP3_2026!` |

O login de cliente e administrador foi confirmado nesta revisão; a conta de gestor está descrita no seed/documentação, sem painel de gestor disponível. Se você alterar uma senha, passe a usar a nova.

### 8.1 Roteiro visual de frontend, backend e banco

1. Abra o catálogo. Os hotéis “Hotel Escola Central” e “Pousada Laboratorio” vêm do MySQL local. Busque pelo nome e abra os quartos de um hotel.
2. Entre com a conta de cliente. Abra Perfil → Editar perfil, altere nome ou telefone e salve.
3. Abra Reservas → Criar rascunho. Escolha datas futuras, dois hóspedes e uma observação identificável. Salve e consulte a listagem.
4. Consulte o banco pelos comandos da próxima seção e confirme o registro em `tb_reserva` e `tb_reserva_status`.
5. Cancele o rascunho pela interface e confirme `CANCELADA` no banco. Esse teste não confirma hospedagem nem cobra valores.
6. Em uma janela anônima, abra o cadastro de guia. Use somente dados fictícios com CPF matematicamente válido e ainda não utilizado no banco local. Confirme que o cadastro entra como `PENDENTE`.
7. Aprove o guia pelo Swagger ou pelo roteiro administrativo abaixo. Confira o SQL e recarregue o catálogo de guias: F04 exige esse recarregamento na versão atual.
8. Teste a troca de senha e o novo login. Faça esse último teste com uma conta local criada por você para preservar a senha do cliente de demonstração.

Para acompanhar as chamadas, pressione **F12 → Network/Rede → Fetch/XHR** antes de interagir. Observe URL, método, status, corpo enviado e resposta. Na porta 3001, `/api/v1` está na mesma origem. JWT, senha e CPF são sensíveis; não compartilhe capturas desses campos. Consulte a aba Console para erros de JavaScript e os logs do contêiner para falhas do backend.

### 8.2 Consultar o MySQL e comprovar persistência

Conecte pelo MySQL Workbench/DBeaver com host `127.0.0.1`, porta `3309`, banco `hospedja`, usuário `hospedja_revisao` e senha fictícia `RevisaoLocalApp#2026`. Para usar o cliente do próprio contêiner:

```powershell
docker compose -f $demoCompose exec db mysql -u hospedja_revisao -p hospedja
```

Digite a senha quando solicitado e execute:

```sql
SELECT id_usuario,nome,email,tipo_usuario,status
FROM tb_usuario ORDER BY id_usuario DESC LIMIT 10;

SELECT r.id_reserva,r.id_usuario,s.codigo,r.checkin,r.checkout,
       r.quantidade_hospedes,r.observacoes
FROM tb_reserva r
JOIN tb_status_reserva s USING(id_status_reserva)
ORDER BY r.id_reserva DESC LIMIT 10;

SELECT id_reserva,id_status_reserva,observacao
FROM tb_reserva_status ORDER BY id_reserva_status DESC LIMIT 10;

SELECT id_guia,nome,status_aprovacao,motivo_reprovacao
FROM tb_guia ORDER BY id_guia DESC LIMIT 10;

SELECT id_log,acao,entidade,id_registro,resultado,motivo
FROM tb_log ORDER BY id_log DESC LIMIT 20;
```

Essas consultas evitam exibir CPF ou hash. A auditoria é assíncrona; atualize a consulta depois de um instante se o último evento ainda não tiver aparecido. Para sair do cliente SQL, use `exit`.

### 8.3 Aprovar um guia sem painel administrativo

No Swagger, execute `POST /api/v1/auth/login` com a conta ADMIN local, copie somente o token para o botão **Authorize**, liste `/api/v1/admin/guias/pendentes` e execute a aprovação usando o ID retornado.

O mesmo fluxo no PowerShell:

```powershell
$apiLocal = 'http://127.0.0.1:3001/api/v1'
$loginAdminBody = @{
  email = 'admin@hospedja.example'
  senha = 'Admin#CP3_2026!'
} | ConvertTo-Json
$loginAdmin = Invoke-RestMethod -Method Post -Uri "$apiLocal/auth/login" `
  -ContentType 'application/json' -Body $loginAdminBody
$adminHeaders = @{ Authorization = "Bearer $($loginAdmin.data.token)" }
$pendentes = Invoke-RestMethod -Uri "$apiLocal/admin/guias/pendentes" -Headers $adminHeaders
$pendentes.data | Select-Object id_guia,nome,status_aprovacao
```

Escolha conscientemente o ID do cadastro fictício que você acabou de criar:

```powershell
$guiaEscolhido = Read-Host 'ID do guia local que deseja aprovar'
Invoke-RestMethod -Method Patch -Uri "$apiLocal/admin/guias/$guiaEscolhido/aprovar" `
  -Headers $adminHeaders
```

Para reprovar outro cadastro ainda pendente, utilize `/reprovar` com JSON `motivo_reprovacao` de 10 a 500 caracteres. Uma decisão já tomada não pode ser repetida pelo fluxo administrativo.

### 8.4 Usar Vite para desenvolver

O ambiente Docker já permite ver a integração sem configurar Vite. Se desejar atualização da interface durante edição, crie ou ajuste `frontend/.env.development.local` com estas duas linhas; esse arquivo é ignorado pelo Git e tem precedência sobre `.env.local` no modo de desenvolvimento:

```text
API_PROXY_TARGET=http://127.0.0.1:3001
VITE_API_BASE_URL=/api/v1
```

Depois execute e abra `http://127.0.0.1:5173/`:

```powershell
npm.cmd run web:install
npm.cmd run web:dev
```

Reinicie o Vite após mudar o arquivo. No Network, o navegador mostrará a origem 5173; o proxy encaminhará as chamadas à API da demonstração em 3001. O banco continuará sendo o MySQL em 3309. O serviço Express da porta 3001 serve o frontend compilado; o da porta 5173 serve os arquivos em desenvolvimento.

## 9. Repetir os testes automatizados

Na raiz do repositório, com Node/npm instalados:

```powershell
npm.cmd ci --no-audit --no-fund
npm.cmd run check
npm.cmd run integrity
npm.cmd run test:coverage
npm.cmd run web:install
npm.cmd run web:test
npm.cmd run web:build
$env:PLAYWRIGHT_EXECUTABLE_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:e2e --prefix frontend
npm.cmd audit --omit=dev
npm.cmd audit --prefix frontend
```

Se o Chrome não estiver nesse caminho, ajuste-o ou instale Chromium com `npx.cmd playwright install chromium` dentro de `frontend` e remova a variável `PLAYWRIGHT_EXECUTABLE_PATH`. O Playwright existente usa a porta 4173 para preview e API simulada; não valida persistência real por si só.

Para banco real e compatibilidade AWS, use projetos isolados. Os arquivos Compose exigem `TEST_MYSQL_ROOT_PASSWORD` e `TEST_DB_PASSWORD`; o `.env` local atual já os contém. Em uma instalação nova, `npm.cmd run setup:local` cria as configurações aleatórias se `.env` ainda não existir. Se já existir, confira os nomes exigidos sem substituir suas configurações reais.

```powershell
docker compose -p codesync-revisao-20261130 -f compose.integration.yaml run --build --rm tests
docker compose -p codesync-revisao-aws84 -f compose.aws-validation.yaml run --build --rm tests
npm.cmd run test:deploy
```

Para o roteiro adicional de navegador com banco real, mantenha a demonstração ativa. Reinicie somente sua API antes de repetir para zerar o limite de autenticação; aguarde o health responder antes do teste:

```powershell
docker compose -f $demoCompose restart api
Invoke-RestMethod 'http://127.0.0.1:3001/health'
node docs/revisao-2026-11-30/fullstack-real.cjs
node docs/revisao-2026-11-30/migration-real.cjs
node docs/revisao-2026-11-30/collect-local.cjs
```

Na versão revisada, `fullstack-real.cjs` retorna código 1 pelas duas falhas de interface descritas; `migration-real.cjs` retorna código 1 pelo preflight. Eles são testes de regressão úteis para as correções futuras. O roteiro de migração cria outro schema isolado com nome próprio e não remove dados de `hospedja`. Os testes completos criam registros fictícios que permanecem na demonstração para inspeção.

Ao terminar o roteiro completo, reinicie novamente a API da demonstração antes de fazer login manual: o último teste exercita propositalmente o HTTP 429. Não use essas reinicializações como solução para limites de autenticação de usuários reais.

```powershell
docker compose -f $demoCompose restart api
node docs/revisao-2026-11-30/public-smoke.cjs
```

O último comando apenas consulta a hospedagem AWS pública e atualiza sua evidência local; exige conexão com a internet.

## 10. Logs, parada e próximos passos

```powershell
docker compose -f $demoCompose logs --tail 80 api
docker compose -f $demoCompose logs --tail 80 db
docker compose -f $demoCompose stop
docker compose -p codesync-revisao-20261130 -f compose.integration.yaml stop db_integration
docker compose -p codesync-revisao-aws84 -f compose.aws-validation.yaml stop db
```

`stop` preserva os volumes e os registros para a próxima execução. Não é necessário apagar volume para repetir os testes. Se uma instalação já tiver volume antigo sem a coluna nova, o seed não o atualiza: execute a migração com o usuário de migração apropriado nesse ambiente local.

Ordem indicada: corrigir e testar o preflight 003; ajustar o menu e a atualização do catálogo; revisar/regenerar manifesto e documentos; renovar a sessão AWS para inspecionar a infraestrutura atual; homologar e implantar a imagem revisada; depois concluir reserva, disponibilidade e pagamentos conforme o backlog. A sessão AWS pode ser renovada pelo responsável usando o AWS CLI existente; só então os itens internos remotos pendentes poderão ser verificados.

## 11. Evidências visuais

As imagens abaixo foram capturadas no navegador acessando a API real da demonstração:

![Catálogo desktop com hotéis e diárias retornados pelo MySQL local](evidencias/catalogo-real-desktop.png)

![Detalhes da hospedagem e quartos retornados pelo banco](evidencias/hotel-quartos-reais.png)

![Rascunho cancelado pela interface e confirmado no MySQL](evidencias/reserva-cancelada-real.png)

![Cadastro de guia recebido e persistido como pendente](evidencias/cadastro-guia-real.png)

## 12. Arquivos da revisão

- `RELATORIO.pdf`: relatório e inventário dos testes para leitura/compartilhamento.
- `RELATORIO.html`: versão navegável com comandos e imagens.
- `RELATORIO.md`: fonte textual deste relatório.
- `INVENTARIO_TESTES.md`: nomes e resultados dos testes, incluindo as falhas.
- `compose.local.yaml`: ambiente local isolado da demonstração.
- `fullstack-real.cjs`, `migration-real.cjs`, `collect-local.cjs` e `public-smoke.cjs`: reprodução e coleta.
- `evidencias/`: JSON, logs e imagens dos resultados efetivamente executados.

Esta revisão não constitui certificação de produção. Ela distingue o que passou, o que falhou e o que permaneceu sem acesso, permitindo reproduzir os resultados antes de uma nova publicação.
