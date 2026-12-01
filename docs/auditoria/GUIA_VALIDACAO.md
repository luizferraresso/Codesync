# Como validar a entrega

**Complemento de 01/12/2026:** a conta ADMIN real foi criada pelo responsável (ID 6), e o acesso à AWS foi confirmado por ele. As instruções de primeiro cadastro abaixo ficam para referência operacional. Para apresentar todo o histórico, consultar [Arquivo legado](ARQUIVO_LEGADO.md): Perfil → Logs de auditoria → Arquivo legado.

## 1. Testar agora no ambiente local preparado

Abra **http://127.0.0.1:3005/#/login**. O Docker deve permanecer aberto. Este ambiente é fictício e independente do RDS.

| Perfil | E-mail | Senha fictícia |
| --- | --- | --- |
| ADMIN | `admin@hospedja.example` | `ValidacaoLocal#2026` |
| Gestor | `gestor@hospedja.example` | `ValidacaoLocal#2026` |
| Cliente | `cliente@hospedja.example` | `ValidacaoLocal#2026` |

1. Entre como ADMIN. Abra Perfil → **Logs de auditoria** ou `/#/app/admin/logs`.
2. Selecione domínio **Hotéis**, entidade **1**, evento **Hotel atualizado** e aplique. A lista vem da API real e do MySQL local.
3. Alterne São Paulo/UTC. O mesmo evento muda de apresentação, preservando seu timestamp UTC.
4. Abra Ver detalhes. Confira classificação antes/depois, conteúdo textual omitido, request_id, operation_id e os eventos correlacionados. Escape fecha o painel e devolve o foco ao botão.
5. Use filtros que não correspondam a nenhum evento para verificar o estado vazio; limpe para recuperar a lista.
6. Saia e entre como gestor. Ele vê somente o hotel ao qual está vinculado; Segurança/Usuários não aparecem entre seus domínios.
7. Como cliente, a tela administrativa é bloqueada e o link não aparece no perfil.

O Swagger local está em **http://127.0.0.1:3005/api-docs/**.

## 2. Gerar uma alteração local e observar a gravação

No PowerShell, as credenciais abaixo são exclusivamente da fixture local. O token fica apenas em variável, sem ser impresso:

```powershell
$taskLogin = Invoke-RestMethod -Uri 'http://127.0.0.1:3005/api/v1/auth/login' -Method Post -ContentType 'application/json' -Body '{"email":"admin@hospedja.example","senha":"ValidacaoLocal#2026"}'
$taskHeaders = @{ Authorization = "Bearer $($taskLogin.data.token)" }
Invoke-RestMethod -Uri 'http://127.0.0.1:3005/api/v1/hoteis/1' -Method Patch -Headers $taskHeaders -ContentType 'application/json' -Body '{"classificacao":4}' | Out-Null
Remove-Variable taskLogin, taskHeaders
```

Na tela, limpe os filtros, escolha Hotéis/entidade 1 e clique Atualizar com **Até agora** marcado. O evento novo deve mostrar classificação de 5 para 4, se essa fixture ainda não tiver sido alterada. Outra alteração posterior mostrará os valores reais daquele momento. A `tb_log` não recebe cópia nova depois do corte.

Para inspecionar por cliente SQL, use `127.0.0.1:3309`. Schema e usuário constam em `evidencias/L6-demo.json`; a senha dessa conta fictícia é `L6Ficticio#2026`. Não usar esses dados no RDS.

```sql
SELECT write_mode, legacy_readonly, cutover_utc, cutover_max_id FROM tb_audit_control;
SELECT evento, resultado, COUNT(*) AS total FROM tb_log_hotel GROUP BY evento, resultado;
SELECT event_id, request_id, operation_id, evento, resultado, entidade_id_original, ocorrido_em, diff
FROM tb_log_hotel ORDER BY ocorrido_em DESC, event_id DESC LIMIT 10;
SELECT COUNT(*) AS arquivo_legado FROM tb_log;
```

O arquivo genérico pode ser lido, mas INSERT/UPDATE/DELETE são negados à conta da aplicação. Não executar DROP ou alterar os dados históricos.

## 3. Validação na AWS — ação pessoal necessária

Aplicação: **https://44.201.28.10/**. Logs: **https://44.201.28.10/#/app/admin/logs**. Swagger: **https://44.201.28.10/api-docs/**.

**Não foi encontrado ADMIN ativo no RDS.** Nenhuma conta com identidade fictícia foi criada em produção. A interface/API já estão publicadas; para entrar com privilégio, configure sua própria conta pelo terminal administrativo. Não enviar CPF, senha ou token no chat.

Abra no console AWS o **Systems Manager → Session Manager**, inicie uma sessão na instância **`i-04224fefd180258c6`**. Não é necessário reabrir acesso ao segredo administrativo ou dar ALTER à aplicação.

### Se ainda não possui uma conta no aplicativo

No terminal da EC2:

```bash
sudo docker exec -it hospedja-api node src/cli/bootstrap-admin.js
```

Informe seu e-mail, nome, CPF válido e senha forte no terminal. A senha é digitada de forma oculta. O cadastro de ADMIN e seu evento de auditoria confirmam juntos. Esses dados são pessoais e ficam no cadastro do aplicativo, sem entrar no diff/motivo do log.

### Se já possui uma conta própria ativa

Não cadastrar uma segunda identidade nem inventar CPF. Execute este bloco no terminal da EC2. Ele pergunta o e-mail e usa o serviço auditado para promover somente uma conta ativa:

```bash
sudo docker exec -it hospedja-api node -e '
const pool = require("./src/config/database");
(async () => {
  const io = require("node:readline/promises").createInterface({ input: process.stdin, output: process.stdout });
  const email = await io.question("E-mail da sua conta existente: ");
  io.close();
  const [users] = await pool.execute("SELECT id_usuario,status FROM tb_usuario WHERE email=?", [email.trim().toLowerCase()]);
  if (users.length !== 1 || users[0].status !== "ATIVO") throw new Error("Conta ativa nao encontrada");
  const updated = await require("./src/audit/context").run({ origin: "OPERADOR" }, () => require("./src/services/user.service").updateOwn(users[0].id_usuario, { tipo_usuario: "ADMIN" }));
  console.log("Perfil ADMIN configurado para o identificador " + updated.id_usuario);
})().catch(() => { console.error("Promocao interrompida; confira a conta e a auditoria."); process.exitCode = 1; }).finally(() => pool.end());
'
```

O e-mail é perguntado interativamente e não fica embutido no comando. O procedimento não reativa contas bloqueadas/inativas. A promoção confirma dentro da transação e registra apenas a mudança de perfil. Depois, saia e entre novamente no frontend para atualizar o perfil da sessão.

### Conferir a interface publicada

1. Entre com sua própria conta ADMIN e abra Perfil → Logs de auditoria.
2. Selecione Segurança. Os eventos conhecidos importados têm badge histórico; os eventos novos aparecem sem esse badge.
3. Abra detalhes, alterne o fuso e filtre por request_id. O legado irrecuperável não é apresentado como evento inventado nessa API.
4. Valide gestores somente com vínculos reais aos hotéis correspondentes. Não criar hotéis/usuários fictícios no RDS para repetir os testes locais.

## 4. Repetir os testes automatizados

Na pasta do repositório:

```powershell
npm.cmd run test:coverage
npm.cmd run build --prefix frontend
npm.cmd test --prefix frontend
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:e2e --prefix frontend
node docs/auditoria/test-l1.cjs
node docs/auditoria/test-l2.cjs
node docs/auditoria/test-l3.cjs
node docs/auditoria/test-l4.cjs
node docs/auditoria/run-db-tests.cjs
$env:AUDIT_E2E_BASE_URL='http://127.0.0.1:3005'
npm.cmd run test:e2e --prefix frontend -- --config=playwright.audit.config.ts
```

Os runners MySQL criam schemas fictícios próprios em 3309. Aguarde o contêiner `codesync-revisao-demo-db-1` ficar saudável se o Docker tiver sido fechado. O último comando usa a fixture local já preparada. Não executar os runners contra o RDS e não aplicar o seed em produção.
