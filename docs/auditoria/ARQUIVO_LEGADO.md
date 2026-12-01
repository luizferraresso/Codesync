# Arquivo legado de auditoria

Implementado em **01/12/2026**, como complemento da entrega L0–L6. Permite apresentar ao orientador os registros que permanecem na `tb_log`, inclusive os que não puderam ser classificados por domínio. O arquivo não possui edição ou exclusão e não depende de migração, permissões adicionais ou nova cópia dos registros.

**Publicado na AWS e validado em 01/12/2026 às 19:31 UTC**, release `8b39d8b56bd62a31178e7b7b5ea4d70a3d4c6164`. Atualize a página com Ctrl+F5 para carregar o novo link caso já estivesse com a aplicação aberta.

## Como apresentar

1. Entrar na AWS com a conta ADMIN real e abrir **Perfil → Logs de auditoria → Arquivo legado**.
2. Ou acessar diretamente **https://44.201.28.10/#/app/admin/logs/legacy** após autenticar.
3. Conferir o resumo: **303 registros preservados**, **25 também por domínio** e **278 somente no legado**. Os 25 são 18 históricos importados e sete eventos nativos da transição; não representam 25 eventos adicionais aos originais.
4. A abertura mostra o arquivo completo, em páginas de 30, sem recorte inicial de sete dias. Usar Próxima/Anterior para percorrer todos os IDs originais.
5. Filtrar por **Somente no legado** para visualizar os 278 anteriormente ausentes da tela; os registros continuam sem classificação inventada.
6. Abrir detalhes: identidade `LEGADO:id_log`, data original, autor/entidade quando disponíveis, resultado, operação, classificação e correlação existente. Alternar São Paulo/UTC e fechar com Escape.
7. Se necessário, filtrar por ID, autor, resultado ou intervalo UTC de até 31 dias. Desmarcar o período para voltar a consultar todo o arquivo.

## Preservação e privacidade

- A leitura usa somente `tb_log`, `tb_audit_backfill_result` e o marco em `tb_audit_control`. Não há INSERT/UPDATE/DELETE, nova migração ou alteração de GRANT nesta funcionalidade.
- Eventos de domínio seguem na tela original. O arquivo inclui também suas cópias históricas e informa essa correspondência para evitar dupla contagem na apresentação.
- Motivos livres, detalhes de payload, mensagens integrais, IP, CPF, senha/hash, JWT e tokens antigos não são expostos. Esses campos nem são selecionados pelo repositório HTTP.
- Rótulos de ação/entidade são exibidos somente se constam das allowlists de produtores conhecidos. Dados desconhecidos não recebem um significado inferido.
- IDs e datas originais são mantidos. Campos ausentes não são preenchidos com dados fictícios, valores atuais ou diffs reconstruídos.
- Somente ADMIN pode ler o arquivo. Gestores não têm escopo de hotel confiável para os registros irrecuperáveis e são bloqueados no servidor.
- O cursor é assinado, separado do cursor de domínio e vinculado ao usuário, filtros e marco do arquivo. SQL e tabelas são fixos; timeout de dois segundos no servidor e três no cliente SQL; respostas sem cache.

## Validação

| Conjunto | Resultado |
| --- | --- |
| Backend completo | 395/395, 31 suítes; cobertura global 84,74% statements, 79,64% branches, 73,43% funções e 87,21% linhas |
| MySQL específico, com conta SQL sem escrita em tb_log | 7/7: paginação completa, isolamento, contagens, filtros, sanitização, cursor e preservação |
| Frontend unitário | 11/11 |
| Playwright com fixtures HTTP | 20/20, incluindo três cenários novos do arquivo |
| Playwright no pacote Docker, API e MySQL reais | 3/3, incluindo arquivo ADMIN e bloqueio de gestor |
| TypeScript/Vite e Docker linux/amd64 | Aprovados |
| Sintaxe / integridade | 66 módulos, 213 imports, 48 tabelas; zero problemas |

O primeiro teste MySQL apontou que a fixture precisava confirmar `legacy_readonly` após aplicar os privilégios. A preparação foi corrigida para executar a confirmação existente e a suíte passou integralmente; não foi necessário alterar o comportamento do banco de produção.

Evidência de integração: `evidencias/arquivo-legado-mysql.json`. Publicação: `evidencias/arquivo-legado-rds.json`. O diagnóstico no RDS percorreu todos os **303 IDs únicos**, confirmou **25 classificados, 278 não mapeados e zero pendentes**, detalhe, filtro por ID/classificação e recusa de gestor. O prefixo histórico de 302 linhas conserva SHA-256 `a98e00544921a1008dbb6784b6276a25061c3eb25bad33372f184c424c4739a1`; o total original continua 303. O intervalo completo vai de **28/10/2026 20:01:31 UTC** a **01/12/2026 15:50:04 UTC**.

O navegador público validou TLS, redirecionamento ao login, ausência de erros JavaScript e layout em 1440/390 px; lista e detalhe anônimos retornam **401**. Evidência: `evidencias/arquivo-legado-publico.json`. O fluxo autenticado foi testado no Docker local com contas fictícias; não se utilizou a senha do ADMIN real. A checagem interna no RDS utilizou o perfil ADMIN existente apenas em contexto operacional de leitura, sem criar JWT.

O ambiente fictício de demonstração em `http://127.0.0.1:3005/` também foi atualizado; sua quantidade de registros difere da produção. O contêiner anterior ficou preservado e parado. Evidência: `evidencias/arquivo-legado-local.json`.

## Repetir localmente

```powershell
node docs/auditoria/test-legacy-archive.cjs
npm.cmd run test:coverage
npm.cmd run build --prefix frontend
npm.cmd test --prefix frontend
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:e2e --prefix frontend
```

O runner usa exclusivamente MySQL fictício em `127.0.0.1:3309`, cria schema isolado e verifica o conteúdo anterior/posterior por SHA-256. Não apontar o runner para RDS.
