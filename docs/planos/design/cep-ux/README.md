# HospedJá — endereço pelo CEP e melhorias de navegação e design

Implementado em 02/12/2026 na branch `feat/cep-endereco-e-ux`, a partir da `main` `b18bb8b`, que contém o PR #12 (redesign e correção do topo no Android) e o PR #13 (documentação). O trabalho foi feito numa worktree separada.

**Situação:** validado no Moto G60s, mesclado na `main` (PR #14, commit `83ed227`) e **publicado na AWS em 02/12/2026, às 13h42 de Brasília**. Veja a seção 9.

## 1. Endereço automático pelo CEP

### Provedor escolhido: ViaCEP, chamado direto do navegador e do APK

| Critério | Verificação |
| --- | --- |
| Documentação oficial | [viacep.com.br](https://viacep.com.br/): `GET https://viacep.com.br/ws/{8 dígitos}/json/`. Formato inválido responde **400**. CEP válido e inexistente responde `{"erro": "true"}`. Sem cadastro nem token. A página alerta que **uso massivo** para validar bases de dados pode bloquear o acesso |
| CORS | Conferido em 02/12 com `curl`: `Access-Control-Allow-Origin: *` no GET e preflight aceito para a origem `https://localhost`, que é a do WebView do APK |
| CSP do site | O `connect-src` passa de `'self'` para `'self' https://viacep.com.br`, sem curingas. Um teste HTTP exige exatamente esse valor |
| APK | O WebView carrega o frontend empacotado, sem a CSP do servidor, e acessa HTTPS normalmente. O APK gerado contém o código do CEP e mantém a API na AWS |
| Credenciais | Nenhuma. Nada é enviado além dos 8 dígitos. O pedido usa `credentials: 'omit'` e `referrerPolicy: 'no-referrer'` |

**Por que não usar um endpoint no backend:** um proxy próprio exigiria rota nova, limite de requisições, testes e cobertura, além de deploy para funcionar, e não traria ganho de segurança: o CEP do endereço comercial não é dado privado, e o endereço comercial é público pela regra do P0. A chamada direta não amplia a superfície da API. A dependência externa fica restrita a um único host na CSP. **BrasilAPI** foi considerada, mas sua documentação é renderizada por JavaScript e não pôde ser conferida. Proxies públicos improvisados não foram usados.

**Limite conhecido:** o ViaCEP é um serviço gratuito sem SLA. Se ficar fora do ar, o formulário avisa e o preenchimento continua manual. A consulta é só uma ajuda: o P0 já previa endereço sem consulta externa obrigatória, e o backend continua validando o endereço como antes (CEP com 8 dígitos e UF entre as 27 siglas).

### Comportamento

Vale para os três fluxos que reutilizam o formulário de endereço (`ProfessionalForm kind="address"`): **solicitação de hospedagem**, **área do gestor** e **correção pelo ADMIN**.

- **Entrada do CEP:**
  - o CEP é o primeiro campo da etapa e usa a máscara `00000-000`, com `inputmode="numeric"` e `autocomplete="postal-code"`;
  - aceita CEP digitado ou colado, com ou sem hífen, ponto ou espaços.
- **Quando a consulta acontece:**
  - só com 8 dígitos;
  - ao digitar, espera 300 ms depois do último dígito; ao colar, consulta na hora;
  - uma consulta por vez, com cache por CEP e timeout de 8 s.
- **O que é preenchido:** rua ou logradouro, bairro, cidade e UF, quando o serviço informa. Número e complemento ficam sempre com o usuário. Todos os campos continuam editáveis.
- **Mensagens:**
  - "Buscando endereço..." durante a consulta;
  - CEP incompleto (ao sair do campo e ao salvar, com erro junto ao campo e foco nele), inválido, não encontrado ou serviço indisponível, este com botão "Tentar novamente";
  - em todos os casos de falha, o preenchimento manual segue livre.
- **Respostas antigas:** são canceladas (`AbortController`) ou ignoradas quando o CEP muda durante a consulta.
- **Edição manual:** um campo editado durante a consulta, ou depois de trocar o CEP, nunca é sobrescrito. Se ele diverge do CEP, aparece um conflito explícito com as opções "Usar o do CEP" e "Manter o que digitei".
- **Troca de CEP:**
  - o endereço anterior não se mistura com o novo: os campos que vieram do CEP antigo são substituídos ou, quando o serviço não informa o novo valor, esvaziados, com o aviso "preencha manualmente";
  - número e complemento são preservados, com o aviso "O CEP mudou: confira o número e o complemento".
- **Endereço salvo:** abre sem consulta. Redigitar o mesmo CEP não sobrescreve valores salvos e só aponta divergências.
- **Salvamento:** nada é salvo automaticamente. Ao salvar, uma consulta pendente é descartada. O payload continua igual: CEP só com dígitos, `pais: 'BR'` e apenas os campos alterados.

Arquivos: `frontend/src/lib/cep.ts` (funções puras), `frontend/src/components/useCepAutofill.ts` (estado da consulta), `frontend/src/components/ProfessionalForms.tsx` e `src/middlewares/frontend.js` (CSP).

## 2. Localização pública da hospedagem

O contrato usado pelo frontend não trazia cidade nem bairro. `GET /api/v1/hoteis` e `GET /api/v1/hoteis/{id}` passam a devolver `localizacao: { bairro, cidade, uf }`, ou `null` quando não há endereço, lidos de `tb_endereco`.

- Rua, número, complemento, CEP e coordenadas **não** são publicados.
- O hotel publicado sempre está aprovado: qualquer mudança de endereço devolve o cadastro a rascunho.
- O site mostra a localização no cartão e no detalhe só quando a API informa cidade e UF. A busca também considera a cidade.
- Sem migração. A consulta usa `SELECT` em `tb_endereco`, que já é lida pela aplicação.

## 3. Navegação e páginas

| Antes | Agora |
| --- | --- |
| "Início" e "Explorar" mostravam o mesmo catálogo | Abas **Início, Favoritos, Guias, Reservas e Perfil**. `/app/explore` e `/app/search` redirecionam para `/app/home`. Favoritos exige login e volta à aba depois de entrar |
| Topo alto no início | Título, busca e filtros compactos. No celular, a frase de apoio sai e a foto do cartão passa a 16:9. "Atualizar catálogo" virou ação secundária. Durante a atualização, a lista continua na tela com indicador discreto (`aria-busy`); se a atualização falhar, a última versão continua visível com aviso e nova tentativa |
| Detalhe com título genérico ("Sua próxima hospedagem") | O título é o **nome real da hospedagem**, seguido de categoria, localização e classificação informada. O bloco "A partir de R$ … / diária" vem com **Ver quartos (N)**, que rola até a seção e põe o foco nela |
| Descrição longa e todas as comodidades antes dos quartos | Descrição em 4 linhas, com "Ler descrição completa". Mostra 6 comodidades, com "Ver todas as N comodidades" |
| Quartos: "Até 2 hóspedes · 1 cama(s)" e só "Ver detalhes" | Fatos em texto natural ("Até 2 hóspedes", "1 cama", "55 m²"), diária junto e ações **Reservar** (`#/app/booking?quarto=ID`) e **Ver detalhes**. No celular, a foto fica ao lado das informações para facilitar a comparação |
| Galeria só com miniaturas | Contador, setas, gesto de arrastar e **ampliação** em `<dialog>`: "Foto N de M", setas do teclado, Esc, botão Fechar e foco devolvido ao abrir e fechar. O Voltar do Android já fecha `dialog[open]`. Legendas, carregamento e falha foram preservados |
| Resolução fixa | O cartão e a foto principal escolhem a miniatura (até 480 px) ou a versão de exibição (até 1920 px) pela largura exibida × densidade da tela. As miniaturas da galeria usam a versão pequena e a foto ampliada, a grande. Enquadramento `object-fit: cover` centralizado nas capas e `contain` na ampliação |
| Promoção de guias com catálogo vazio | O convite a guias só aparece quando há guias publicados, com a contagem real |
| "Ajuda e SAC — Em desenvolvimento" levava a tela indisponível | Texto informativo, sem link: "Atendimento online (SAC) — Ainda não disponível" |

## 4. Formulários

- Login, cadastro e recuperação: no celular, o bloco roxo virou uma faixa curta, com Voltar, marca e título, e o primeiro campo subiu. No desktop, a composição em duas colunas foi mantida.
- Cadastro de cliente e de guia:
  - erros junto a cada campo (`aria-invalid` e `aria-describedby`), com resumo no topo e **foco no primeiro erro**;
  - as validações existentes foram mantidas (CPF, senha de 10 caracteres a 72 bytes, confirmação e data de nascimento), e o servidor continua validando tudo.
- Senha e confirmação, no cadastro e na redefinição de senha: botão único Mostrar/Ocultar e aviso imediato "As senhas coincidem" ou "ainda não coincidem".
- Formulários profissionais: o erro aparece junto ao campo, e o foco vai para o primeiro erro.

## 5. Reservas

- **Resumo antes de salvar:** hospedagem, quarto, datas, noites, hóspedes, quantidade de quartos, diária e estimativa total, com a frase de que o valor final é calculado pelo servidor e que a reserva fica **aguardando pagamento** até a aprovação.
- **Situações na lista:**
  - **Rascunho:** datas sem quarto; nada reservado ou cobrado.
  - **Aguardando pagamento**
  - **Confirmada**
  - **Cancelada**
  - Cada situação tem uma explicação curta, além da hospedagem, do quarto e das noites.
- **O que não mudou:**
  - o envio continua só com `id_tipo_quarto` e `quantidade_quartos`, sem preço;
  - a `Idempotency-Key`, a validação da URL do checkout, a consulta da situação no backend e a chave de pagamento desligada;
  - os avisos de que não há disponibilidade por data.

## 6. Medidas antes e depois

As duas versões usaram os mesmos dados simulados no navegador e o mesmo script ([`capturas.cjs`](capturas.cjs)). A versão anterior foi compilada da `main` `b18bb8b` num checkout isolado. As medidas são posições do topo da página em px CSS. As 3 hospedagens têm descrição longa e 10 comodidades.

| Tela | Medida | Antes | Depois |
| --- | --- | --- | --- |
| Início 390 × 844 | Nome do 1º hotel | 842 | **557** |
| Início 390 × 844 | Preço do 1º hotel | 931 | **609** (dentro da 1ª tela) |
| Início 360 × 740 | Nome / preço | 857 / 946 | **540 / 592** |
| Início 768 / 1440 | Nome do 1º hotel | 847 / 899 | **665 / 713** |
| Detalhe 390 | Seção de quartos | 1448¹ | **1191**; "Ver quartos" a cerca de 265 px, na primeira tela |
| Detalhe 1440 | Seção de quartos | 1349¹ | **1090** |
| Login 390 | Primeiro campo | 409 | **232** |
| Cadastro 390 | Primeiro campo | 511 | **306** |

¹ Antes não havia âncora da seção; a medida é o início da grade de quartos.

As posições variam com as fontes instaladas. No CI (Linux), com outras fontes, o nome ficou em 609 px. Por isso o teste automatizado não usa um número fixo: ele verifica que nome e preço aparecem inteiros na primeira tela, acima da navegação inferior. A versão anterior não atendia a esse critério.

A revisão anterior mediu cerca de 879 px para o nome e 2.100 px para os quartos com dados e fotos reais. Esses números não são comparáveis diretamente com os simulados.

Capturas (dados e imagens de teste, sem fotos ou cadastros reais), na pasta [`capturas/`](capturas/): `antes-*` e `depois-*` do início, detalhe, quartos, fotos ampliadas, endereço com CEP, cadastro (com erros), login, resumo da reserva, reservas e perfil, em 360, 390, 768 e 1440 px. As medidas estão em `medidas-antes.json` e `medidas-depois.json`.

## 7. Testes executados (02/12/2026)

| Conjunto | Resultado |
| --- | --- |
| Frontend unitário (`npm test`) | **38/38**. Novos: 12 de CEP (máscara, colagem, sucesso, 400, não encontrado, parcial, resposta inválida, rede, HTTP, timeout, cancelamento, regras de preenchimento e conflito) e 4 de textos naturais e situações de reserva |
| TypeScript e build web | Aprovados |
| Playwright (`npm run test:e2e`, ViaCEP sempre simulado) | **58/58**. Novos: 9 de CEP (primeiro campo e sem salvamento automático; hífen, colagem e digitação com uma consulta; incompleto com foco; inválido e não encontrado com preenchimento manual; parcial; falha e nova tentativa; troca rápida com resposta atrasada; edição manual durante a consulta; endereço salvo sem consulta e troca de CEP no gestor) e 12 de UX (abas e redirecionamentos, posições no celular, localização opcional, atualização sem apagar a lista, guias condicionais, "Ver quartos" e comodidades, textos dos quartos e vínculo da reserva, ampliação com teclado e gesto, erros e senha, topo da autenticação a 360 px, SAC sem link, resumo da reserva) |
| Backend (`npm run test:coverage`) | **656/656**, 43 suítes (eram 654). Cobertura: 83,79% statements, 76,74% branches, 75% funções, 86,03% linhas, dentro dos limites |
| `npm run check` / `npm run integrity` | 0 erros / 0 problemas |
| MySQL 8.0 descartável (réplica do CI) | `db:migrate` e `test:db`: **23/23**. Conferência da consulta nova com dados descartáveis: localização devolvida e nenhum vazamento de rua, número ou CEP. Contêiner removido |
| Android | `android:apk` e `android:test` (testes locais, lint e APK de instrumentação): BUILD SUCCESSFUL. APK com `overlaysWebView: false`, API `https://44.201.28.10/api/v1` e código do CEP; SHA-256 `9ee52b09693c8385…` |
| Responsividade | Sem rolagem horizontal em 360, 390, 720, 768, 1280 e 1440 px nas telas do teste de design e nas capturas |

### Android físico (Moto G60s, Android 12), com autorização do responsável

O APK `9ee52b09693c8385…` foi instalado com `install -r`, que preserva os dados. A sessão ADMIN foi aberta pelo responsável no próprio aparelho. As conferências usaram a API e as fotos reais da AWS, **somente com leitura**: a conferência nova bloqueia na WebView qualquer envio que não seja GET, e o contador de envios bloqueados terminou em 0.

| Conjunto | Resultado |
| --- | --- |
| `docs/mobile/test-device.py`: instrumentados (pacote, HTTPS real, CORS, catálogo, 401, proteção do topo) | **4/4** |
| `docs/mobile/test-design-phone.cjs`: conferência visual | **7/7**, sem itens pulados |
| `docs/mobile/test-cep-ux-phone.cjs` (novo) | **10/10**, sem itens pulados (detalhes abaixo) |
| `docs/mobile/test-professional-phone.cjs` | **8/8** |
| `docs/mobile/test-authenticated-phone.cjs` | **8/8** |

Itens verificados pelo script novo:
- abas e redirecionamento de `/app/explore`;
- nome e preço do primeiro hotel na primeira tela: 580 e 607 px, com a barra inferior em 818 px, num viewport de 432 × 890;
- título com o nome real e "Ver quartos";
- quartos com "Até 3 hóspedes", "1 cama" e "55 m²", e o link de reserva do quarto certo;
- fotos ampliadas na versão de exibição, e o Voltar do Android fecha a ampliação;
- erros do cadastro junto aos campos, com o campo em foco visível com o teclado aberto;
- SAC sem link;
- resumo da reserva, sem salvar;
- **CEP real pelo ViaCEP** na edição do Hotel Horizonte Tower: máscara, teclado numérico e preenchimento, **sem salvar**;
- topo visível depois de reiniciar o app.

Evidências: `docs/mobile/evidencias/` e [`evidencias/`](evidencias/), que contém `aparelho-cep-ux.json` e capturas do início, do detalhe, dos quartos, das fotos ampliadas, do resumo da reserva e do CEP.

Ajustes nos scripts do aparelho:
- `test-authenticated-phone.cjs` deixou de clicar no coração de favoritos. Desde o PR #8 os favoritos ficam no servidor, então o clique gravaria no RDS de produção.
- O mesmo script passou a usar o rótulo "Administrador", como o `test-professional-phone.cjs`.

A cópia de entrega `entrega-mobile/HospedJa-android-aws-debug.apk` foi atualizada pelo `verify-android-apk.py`. A versão anterior ficou guardada como `HospedJa-android-aws-debug-anterior-0f412b1.apk`.

### Não executado

- Zoom de 200% e leitor de tela foram avaliados só pelo código e pelos papéis ARIA verificados no Playwright.

## 8. Reprodução

```powershell
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
npm.cmd run test:e2e --prefix frontend
npm.cmd run test:coverage
# Capturas: servir o build (vite preview) e então
node docs/planos/design/cep-ux/capturas.cjs http://127.0.0.1:4173 <pasta> depois
```

O build web e o build Android usam a mesma pasta `frontend/dist`. Rode-os em sequência e reconstrua o web antes do Playwright.

## 9. Publicação na AWS (02/12/2026, 13h42)

Autorizada pelo responsável depois da validação no aparelho. O merge do PR #14 foi feito com o CI verde. A `main` mesclada (`83ed227`) passou novamente em API, MySQL, Frontend e Android antes do deploy.

| Fase | Resultado |
| --- | --- |
| `status` | RDS `available`, privado, MySQL 8.4; role da EC2 só com `hospedja-secrets-read` e `hospedja-ses-password-recovery`; SES verificado |
| `upload` | Pacote do commit `83ed227` conferido por SHA-256 na EC2; imagem `hospedja:ab042d3201ad` construída |
| `deploy` | Preflight (TLS, sessão, migrações 003–005) e checagem HTTP do candidato aprovados; volume de fotos montado; contêiner anterior preservado e parado para rollback |
| `verify` | Health 200; contratos publicados; rotas profissionais e checkout protegidos (401); recuperação genérica 202; catálogo 200; pagamento desligado, como esperado |

Sem migração e sem mudança de banco, IAM, Nginx, certificado ou IP. A chave de pagamento continua `false`.

Conferência pública, só com leitura (o navegador bloqueava métodos diferentes de GET):
- CSP com `connect-src 'self' https://viacep.com.br`;
- bundle novo publicado;
- `GET /api/v1/hoteis` e `/hoteis/{id}` com `localizacao` (bairro "Centro Financeiro", cidade "São Paulo", UF "SP"), sem rua, número, CEP ou CNPJ;
- no navegador, em 390 e 1440 px: `/app/explore` redireciona para o Início, a localização aparece no cartão, o título do detalhe é "Hotel Horizonte Tower", não há erro de CSP, não há rolagem horizontal e nenhuma escrita ocorreu;
- no celular de 390 px, nome e preço do primeiro hotel aparecem em 557 e 609 px.

Capturas: `evidencias/producao-*.png`. As evidências operacionais sem segredos estão em `docs/planos/p7/evidencias/` (`release.json`, `aws-build.json`, `aws-deploy.json` e `verify-public.json`).

**Rollback:** o contêiner anterior (`hospedja-api-previous-20261202164254-…`, versão `0f412b1`) ficou preservado na EC2. Não houve migração, então voltar à versão anterior não exige nenhuma mudança no banco.
