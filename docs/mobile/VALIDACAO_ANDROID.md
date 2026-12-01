# Integração Android com AWS — resultado de 01/12/2026

**APK compilado, instalado e testado no Moto G60s do responsável, com Android 12 (API 31). A conexão com a AWS foi finalizada.** O responsável digitou suas credenciais no próprio celular; os testes autenticados utilizaram a sessão existente, sem ler senha/JWT ou registrar dados pessoais.

## Entrega e configuração

- APK de validação: `C:\Arquivos de Aula\Codesync\entrega-mobile\HospedJa-android-aws-debug.apk`.
- Pacote: `br.com.codesync.hospedja`, versão 1.0, minSdk 23 e targetSdk 35.
- API incorporada: **https://44.201.28.10/api/v1**. Origem local do WebView: **https://localhost**.
- O frontend é empacotado dentro do APK; `server.url` não é utilizado para carregar o site remotamente.
- SHA-256 do APK validado no aparelho: **`f031b61746aa3385ea3e91c33bc614e024f9126c20841d1e6679d10440d59e39`**, tamanho 4.232.499 bytes, assinatura APK v2 conferida.
- Esta entrega é **debug para validação acadêmica**, não uma publicação assinada para Google Play. A validação física cobre esse aparelho; minSdk declarado não equivale a teste em todas as versões Android.

## Problemas encontrados e corrigidos

1. **API não definida no build Android:** o caminho relativo `/api/v1` era resolvido no servidor local do WebView. O modo `android` agora usa um endereço HTTPS remoto versionado em `frontend/config/mobile.ts`. Uma `.env.local` com a configuração web não troca mais o endpoint Android por engano. `VITE_ANDROID_API_BASE_URL` permite override explícito, com validação.
2. **CORS da AWS:** o preflight de `https://localhost` não recebia autorização. A origem foi incluída na configuração real da EC2, preservando a origem web e recusando origens externas. `aws/deploy-ec2.sh` mantém essa origem em futuras publicações. Não houve alteração de schema, dados de negócio ou GRANT no RDS.
3. **Ferramentas de build:** o wrapper Gradle 9.7.1 foi substituído por **8.11.1**, combinação documentada para Capacitor 7/AGP 8.7.2, com checksum oficial. JDK 21 e SDK 35 foram preparados em uma pasta portátil do workspace; o Java global não foi substituído.
4. **Comando Windows:** `android:apk` usa um runner Node que invoca Java/Gradle sem depender de `./gradlew` no CMD e aceita os caminhos com espaços deste workspace.
5. **Cache Gradle no Windows:** a primeira compilação falhou ao mover um workspace temporário. A execução com `--no-watch-fs`, um worker e daemon descartável passou. Não foi desativado antivírus nem apagado cache pessoal.
6. **Configuração nativa:** backup de dados do aplicativo e tráfego HTTP foram desabilitados; permissões foram ordenadas corretamente no manifesto. O teste de contexto ainda apontava para o pacote do template e foi corrigido.
7. **Manifesto de integridade:** builds, caches, assets gerados pelo Capacitor e configurações locais Android ficam fora do SHA256SUMS; fontes nativos e configurações versionadas continuam verificados. Há teste específico que cobre essa distinção.

## Testes executados

| Conjunto | Resultado / alcance |
| --- | --- |
| Build Android local | **BUILD SUCCESSFUL**; APK gerado e assinatura verificada |
| Android lint | **Zero erros, 16 avisos**; avisos remanescentes de atualização de dependências/recursos, sem desligar verificações |
| Teste Java local original | 1/1; teste de exemplo, não utilizado como evidência dos fluxos de negócio |
| Instrumentados no Moto G60s | **4/4**, repetidos no APK final e vinculados ao SHA-256 |
| Automação da WebView autenticada no Moto G60s | **6/6 verificações**, usando conta ADMIN real e API AWS |
| Backend unitário/HTTP | **401/401**, 32 suítes; inclui cinco verificações de CORS e exclusão de artefatos Android do manifesto |
| Cobertura backend | 84,74% statements, 79,72% branches, 73,43% funções, 87,21% linhas |
| Frontend unitário | **13/13**, incluindo destino Android e recusa de URL insegura |
| Playwright web | **20/20**, login, perfil, catálogo, rascunhos, logs e arquivo legado com fixtures controladas |
| TypeScript/Vite web e Android | Aprovados; 53 módulos transformados |

Os quatro testes instrumentados verificaram pacote/configuração nativa, HTTPS real sem ignorar certificados, preflight Android, consultas reais de hotéis/quartos/guias na WebView e recusa 401 sem autenticação. As seis verificações autenticadas cobriram:

1. ADMIN autenticado no frontend nativo com API AWS.
2. Logs por domínio: filtro, UTC e painel de detalhes.
3. Arquivo legado: 303 registros, classificação, detalhe e paginação.
4. Falha de rede simulada somente na WebView e recuperação pela interface; a rede foi restabelecida ao final.
5. Catálogo/navegação sem deslocamento horizontal no celular.
6. Sessão preservada após encerrar o processo e reabrir o aplicativo, com revalidação no backend.

Evidências em `docs/mobile/evidencias/`: `apk.json`, `aws-cors.json`, `physical-device.json`, `physical-instrumentation.txt` e `authenticated-phone-ui.json`. Elas contêm resultados técnicos, sem e-mail, CPF, senha, JWT ou conteúdo de mensagens.

Foi acrescentado um workflow Android que compila APK, executa lint e instala o aplicativo em emulador API 35 com testes reais de HTTPS/WebView. A publicação e seu resultado ficam registrados no relatório de CI após execução.

## Limites de dados e pendências reais

A AWS respondeu **200**, mas retornou **zero hotéis, zero quartos e zero guias** na consulta pública feita nesta validação. O catálogo vazio é esperado para esses dados. Não foram criados hotéis/usuários fictícios ou reservas de teste no RDS.

Assim, a leitura de detalhes de hotel/quarto/guia, favoritos de uma hospedagem e criação/cancelamento de rascunho **não foram exercitados com dados reais pelo celular**. Esses fluxos possuem testes web controlados e verificações anteriores de backend/MySQL; a validação nativa com recursos reais depende do cadastro/aprovação desses recursos. Não se apresenta essa cobertura anterior como um teste físico de reserva realizado hoje.

Cadastro de nova identidade, edição de dados pessoais e troca de senha na produção também não foram executados pela automação do celular. Para a conferência manual, o responsável deve usar seus próprios dados e credenciais diretamente no aplicativo.

Pagamento Mercado Pago, reserva comercial confirmada, SAC/chatbot, painéis operacionais completos e funcionalidades futuras continuam fora do produto atual. Não há cobrança nem confirmação comercial no APK.

## Como continuar testando no celular

O aplicativo já está instalado no aparelho autorizado. Use sua conta real do ambiente AWS; contas fictícias do servidor local não existem automaticamente na AWS.

1. Conferir Início, Guias, Perfil e Minhas reservas. Um catálogo vazio deve exibir o estado correspondente, sem erro de conexão.
2. Como ADMIN, abrir Perfil → Logs de auditoria → Arquivo legado e verificar o resumo 303/25/278.
3. Testar filtros e detalhes, alternar São Paulo/UTC e voltar para a página anterior.
4. Fechar e reabrir o aplicativo; a sessão deve continuar válida enquanto o token não expirar e a conta estiver ativa.
5. Quando houver hotel/quarto e guia aprovados no banco real, validar detalhes e favoritos. Testar rascunho/cancelamento conscientemente com a própria conta, lembrando que a auditoria ficará registrada.

Para administrar os recursos existentes pela API, usar **https://44.201.28.10/api-docs/** com a própria conta ADMIN. O painel completo de cadastro de hospedagens ainda não faz parte do frontend entregue.

## Reproduzir o build no Windows

Na pasta do repositório:

```powershell
python scripts/setup-mobile-tools.py
npm.cmd ci --prefix frontend --no-audit --no-fund
npm.cmd run android:apk --prefix frontend
npm.cmd run android:test --prefix frontend
python scripts/verify-android-apk.py
```

As ferramentas portáteis ficam em `..\ferramentas-mobile`. Com instalação própria, configurar `MOBILE_JAVA_HOME`/`JAVA_HOME` para JDK 21 e `ANDROID_HOME` para o SDK com plataforma 35 e build-tools. Essas variáveis não são gravadas globalmente pelo runner.

Para testar no Android conectado por USB:

```powershell
python docs/mobile/test-device.py
# Depois de entrar com sua conta ADMIN no próprio celular:
node docs/mobile/test-authenticated-phone.cjs
```

O runner físico instala somente o aplicativo e seu pacote de testes. Não desinstala uma instalação com assinatura incompatível nem apaga seus dados automaticamente. O teste autenticado fecha/reabre somente o HospedJa e deixa a rede da WebView habilitada ao terminar.

## Referências técnicas

- [Capacitor 7 — JDK 21, AGP 8.7.2 e Gradle 8.11.1](https://capacitorjs.com/docs/v7/updating/7-0).
- [Compatibilidade AGP 8.7 e SDK 35](https://developer.android.com/build/releases/agp-8-7-0-release-notes).
- [SDK e ferramentas oficiais Android](https://developer.android.com/studio).
- [Testes instrumentados Android](https://developer.android.com/training/testing/instrumented-tests).
- [Automação de WebView Android pelo Playwright](https://playwright.dev/docs/api/class-androidwebview).
