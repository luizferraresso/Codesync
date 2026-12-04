# HospedJá — estado atual do projeto

**Na `main` desde 03/12/2026 (PR #31), ainda sem publicação:** [cidades em cards e correção da busca](planos/cidades/README.md). O início passa a oferecer destinos com fotos licenciadas e a busca compartilha a elegibilidade de quartos, ofertas e cidades. Os registros de produção abaixo continuam descrevendo suas próprias publicações. Em 04/12/2026 foi corrigido o carregamento das fotos desses cards (a API não servia `/images/cities`); [detalhes](planos/cidades/README.md#correção-fotos-dos-cards-não-apareciam-04122026).

**Publicado em produção em 03/12/2026, às 17h02:** `main` `4f64f99`, com **SAC respondendo com IA (DeepSeek)** (PR #30) e limites de login separados por conta e por IP (PR #29), sobre a publicação das 16h15 (`a03f59c`): modo escuro (PR #24), depois da reserva (#25), busca (#26), estornos e penalidades com decisão humana (#27) e **login com código por e-mail** (#28, entrega do Victor). Migrações 007 e 008 aplicadas depois do snapshot `hospedja-pre-p1-20261203-1910`. Detalhes na tabela de publicação abaixo. Revisão dos estornos: [revisão da entrega](revisao-estornos-2026-12-03/REVISAO.md).

**Documento oficial da entrega do Checkpoint 4, a apresentação final do projeto (03/12/2026).** Os demais relatórios datados em `docs/` são históricos e registram o estado de cada etapa.

Equipe CodeSync. Os modelos (requisitos, DER, diagramas de classes e de sequência) foram produzidos pelo grupo. O frontend partiu do protótipo Figma e da contribuição de um integrante, e o aplicativo Android foi iniciado por outro colaborador. A integração, as correções e as etapas finais foram construídas sobre essa base.

## Arquitetura

```text
Site (React/TypeScript)   ─┐
                           ├─ HTTPS ─ Nginx (EC2) ─ API Node.js/Express (Docker) ─ MySQL 8.4 (RDS privado, TLS)
Android (Capacitor)        ─┘                              │
                                                           ├─ Fotos: volume persistente na EC2
                                                           └─ E-mail: Amazon SES (código de login e recuperação de senha)
```

- **AWS:** EC2 t3.micro com Nginx/HTTPS e Docker; RDS MySQL 8.4 sem acesso público, criptografado e acessível só pela EC2; segredos no SSM Parameter Store; a role da EC2 tem só as permissões necessárias.
- **Backend:** rotas → validação Zod → controllers → serviços (regras, permissões, transações) → repositórios SQL.
- **Segurança:**
  - senha com bcrypt e sessão JWT com versão (trocar ou recuperar a senha revoga as sessões);
  - perfil e vínculos lidos do banco a cada requisição;
  - cadastro de terceiro responde 404;
  - rate limit no login e na recuperação de senha.
- **Auditoria:** eventos por domínio (13 destinos), gravados na mesma transação da operação; falha na auditoria desfaz a operação. Os 303 registros históricos estão preservados como somente leitura.

## Publicação em produção (02/12/2026, atualizada em 03/12)

| Etapa | Resultado |
| --- | --- |
| Commit publicado | `4f64f99` (`main`, PRs #24 a #30); histórico das atualizações abaixo |
| Snapshot antes da migração | `hospedja-pre-p1-20261202-0232`, disponível |
| Migração 005 + permissões nas 4 tabelas novas | Aplicada; política IAM temporária removida ao final |
| Nginx | Limite de upload de 6 MB |
| SES | Permissão de envio só para o remetente verificado; e-mail de recuperação aceito pelo SES |
| Deploy | Candidato aprovado, preflight e verificação de release OK; versão anterior preservada para rollback |
| Verificação pública HTTPS | Health, Swagger, rotas novas protegidas (401), recuperação 202, catálogo 200 |
| Recuperação de senha em produção | Validada pelo responsável: e-mail recebido, senha trocada, senha antiga recusada e nova aceita |
| Atualização 02/12, 01h20 | Commit `46acc4f` (PR #7): redução de fotos no aparelho. Só frontend, sem migração; candidato aprovado, versão anterior preservada para rollback, verificação pública OK |
| Atualização 02/12, 01h52 | Commit `1adc5a4` (PR #7): cadastro de guia explica que a ficha precisa ser enviada à aprovação; ADMIN só decide cadastros enviados. Só frontend e uma mensagem da API, sem migração; verificação pública OK |
| Atualização 02/12, 05h37 | Commit `3659861` (PR #8): **favoritos salvos na conta** (`/api/v1/favoritos`). Sem migração (`tb_favorito` já existia); o preflight passou a exigir e confirmou o GRANT de escrita em `tb_favorito`. Candidato aprovado, versão anterior preservada para rollback; verificação pública OK e rotas de favoritos protegidas (401) |
| Atualização 02/12, 10h17 | Commit `fed0f6a` (PR #10): **reserva de quarto com total calculado no servidor e pagamento pelo Mercado Pago (modo de teste)**, publicado com `PAYMENTS_ENABLED=false` (o token ainda não está no SSM). Sem migração; o preflight confirmou o GRANT de escrita em `tb_reserva`, `tb_reserva_status`, `tb_item_reserva`, `tb_pagamento` e `tb_pagamento_status`. Candidato aprovado, versão anterior preservada para rollback; verificação pública OK: rotas de pagamento publicadas, checkout protegido (401), configuração `habilitado=false` e retorno redirecionando (303) para a tela de status. APK atualizado posteriormente com o redesenho (linha seguinte) |
| Atualização 02/12, 11h41 | Commit `0f412b1` (PR #12): **novo design responsivo** no catálogo, galeria, autenticação, perfil e áreas profissionais; navegação e campos padronizados. CI verde (API, MySQL, Frontend e Android 15). Sem migração; pagamento permanece desligado. Candidato aprovado, preflight e verificação pública OK; versão anterior preservada para rollback. Conferência em navegador desktop/mobile sem operações de negócio |
| Atualização 02/12, 13h42 | Commit `83ed227` (PR #14): **endereço preenchido pelo CEP** (ViaCEP, chamado do navegador e do APK; CSP `connect-src` com `https://viacep.com.br`), **localização pública** (bairro, cidade e UF) no catálogo e melhorias de navegação (aba Favoritos no lugar de Explorar, com redirecionamento), hospedagem, quartos, fotos ampliadas, formulários e reservas. CI verde na `main` (API, MySQL, Frontend e Android). Sem migração; pagamento continua desligado. Fluxo status → upload → deploy → verify: preflight e verificação pública OK; versão anterior preservada para rollback. Conferência pública só de leitura: CSP, localização sem campos privados, catálogo e detalhe em 390 e 1440 px. Detalhes em `docs/planos/design/cep-ux/README.md` |
| Atualização 02/12, 17h54 | Commit `584434c` (PRs #15 e #16): **pagamento ligado** (`PAYMENTS_ENABLED=true`) com o Access Token no SSM. As credenciais de teste novas do Mercado Pago (`APP_USR-` da conta vendedora de teste) geram pagamentos com `live_mode=true`; o deploy usa `HOSPEDJA_MP_LIVE_MODE=true` e o recebedor obrigatório `HOSPEDJA_MP_COLLECTOR_ID` (User ID da conta vendedora de teste). Sem migração. Fluxo status → upload → deploy → verify: preflight e verificação pública OK (`habilitado=true`, checkout protegido 401); versão anterior preservada para rollback. Primeiro pagamento de teste feito pelo responsável com a conta compradora de teste: aprovado no Mercado Pago, retorno pelo IP aceito e reserva confirmada após "Verificar pagamento" |
| Atualização 03/12, 00h25 | Commit `8f8570f`: **chatbot SAC** em modo FAQ (sem chave do DeepSeek no servidor; nenhuma chamada externa), **envio de foto sem corte em 15 s** e mensagens específicas (PR #19), e **correções da revisão** (PR #18): validade de 30 min no link do Mercado Pago, aprovação tardia conferida, link abandonado expira e libera o cancelamento, limites por conta e cadastro com 409 genérico. Snapshot `hospedja-pre-p1-20261203-0313`; fase `migrate` sem mudança de schema, só com GRANT de escrita em `tb_atendimento` e `tb_mensagem` (o preflight passou a exigi-lo); política IAM temporária removida. Deploy com `PAYMENTS_ENABLED=true`, `MP_EXPECTED_LIVE_MODE=true` e recebedor conferido; candidato aprovado, versão anterior preservada para rollback; verificação pública OK (pagamento ligado, rotas protegidas 401, chatbot exige login) |
| Atualização 03/12, 13h37 (UTC) | Commit `7a54094` (PR #22): **passeio com guia**: o cliente solicita, o guia aceita ou recusa e o cliente paga pelo Checkout Pro, em reserva própria. Snapshot `hospedja-pre-p1-20261203-1325`; fase `migrate` sem mudança de schema, só com GRANT de escrita em `tb_reserva_guia`; política IAM temporária removida. Imagem `hospedja:3506aa0c8c8a`; deploy com `PAYMENTS_ENABLED=true`, `MP_EXPECTED_LIVE_MODE=true` e recebedor conferido; candidato aprovado, versão anterior preservada e parada para rollback; verificação pública OK (pagamento ligado, rotas protegidas 401). Conferido sem login: `POST /passeios` e `GET /guias/me/contratacoes` respondem 401 e o catálogo traz `contratavel`. O único guia público em produção ainda não é contratável (não tem conta de guia com diária); APK não regerado nesta publicação |
| Atualização 03/12, 16h15 | Commit `a03f59c` (PRs #24 a #28): **modo escuro**, **depois da reserva**, **busca com disponibilidade**, **estornos e penalidades com decisão humana** e **login com código por e-mail** (Amazon SES). Snapshot `hospedja-pre-p1-20261203-1910`; migrações 007 (estornos/penalidades) e 008 (`tb_usuario_mfa_email`) com GRANTs, política IAM temporária removida. Chave `/hospedja/prod/MFA_ENCRYPTION_KEY` criada no SSM (SecureString; não rotacionar a cada deploy). A fase `migrate` termina com `MFA_CONFIG_PENDENTE` no preflight (esperado: o `api.env` antigo ainda não tinha o MFA); o preflight completo passou na fase `deploy`. Pagamento preservado (`PAYMENTS_ENABLED=true`, `MP_EXPECTED_LIVE_MODE=true`). Verificação pública OK. Sessões anteriores deixaram de valer; todos entram de novo com o código |
| Atualização 03/12, 17h02 | Commit `4f64f99` (PRs #29 e #30): **SAC com IA** e **limites de login**. O login passou a ter limites separados (10 tentativas por conta+IP e 100 por IP em 15 min; código por e-mail com limite próprio), porque o limite único por IP bloqueava uma sala inteira depois do MFA. O deploy agora grava `DEEPSEEK_MOCK=false` e `DEEPSEEK_MODEL=deepseek-flash` quando `HOSPEDJA_SAC_AI_ENABLED=true` e confere a chave `/hospedja/prod/DEEPSEEK_API_KEY` (SSM, SecureString) e o modelo em `GET /models`, sem gastar tokens; sem a chave válida o deploy para. Sem migração. Preflight (migrações 003/004/005/007/008 e MFA) e release OK; container anterior preservado e parado para rollback; verificação pública OK. Respostas da IA conferidas nos logs da API (`[SAC] tokens`), sem avisos. Todo deploy repete `HOSPEDJA_PAYMENTS_ENABLED=true HOSPEDJA_MP_LIVE_MODE=true HOSPEDJA_MP_COLLECTOR_ID=<User ID da vendedora de teste> HOSPEDJA_SAC_AI_ENABLED=true` |
| APK 03/12, depois das 17h02 | Gerado de `4f64f99` (SHA-256 `7d0929fbb29ebd20…`), instalado no Moto G60s com `install -r`. Testes só de leitura com a sessão ADMIN depois da troca de senha pelo responsável: perfil, ocorrências (sem penalidades), administração de cadastros, decisões e estornos (fila visível, nada decidido), área da hospedagem, auditoria (recuperação de senha registrada), início, detalhe de hospedagem, reservas, detalhe de reserva paga com o texto novo de cancelamento e o atalho "Solicitar ou acompanhar estorno", guias e favoritos, sem erros |
| APK 03/12, 16h18 | Gerado de `a03f59c` (SHA-256 `a3ab9abe1b1b3c69…`), instalado no Moto G60s com `install -r`. Testes só de leitura com a sessão ADMIN: login com código, perfil, ocorrências, decisões e estornos, auditoria, catálogo, guias, reservas, detalhe de reserva paga (atalho de estorno visível) e favoritos, sem erros |
| APK | SHA-256 `38b839336adcbc36…`, do commit `8f8570f`, instalado no Moto G60s com `install -r`. 37 verificações aprovadas no aparelho (4 instrumentadas, 6 de design sem login, 8 das áreas profissionais, 8 autenticadas e 10 de CEP/UX com a sessão ADMIN), mais o chatbot aberto e fechado sem enviar mensagem; só leitura em produção. Anterior guardado em `entrega-mobile` (`…-anterior-pre-8f8570f.apk`) |

Evidências sem segredos: `docs/planos/p7/evidencias/`. Ponto de retorno: tag `pre-p1-estavel` mais o snapshot acima.

## Funcionalidades disponíveis

| Área | O que funciona |
| --- | --- |
| Conta | Cadastro de cliente e guia, **login em duas etapas com código de 6 dígitos enviado ao e-mail da conta** (válido por 5 min, uso único; 5 erros bloqueiam por 5 min; reenvio após 60 s), perfil, troca de senha e **recuperação por e-mail**. Contas sem caixa de e-mail real não conseguem entrar |
| Catálogo | Hospedagens, quartos e guias aprovados, com **fotos** (ampliação com contador), **bairro, cidade e UF**, busca e filtros |
| Área da hospedagem | Cliente solicita hospedagem em etapas (dados, endereço com **preenchimento pelo CEP**, quartos, fotos); depois de aprovado, vira gestor e mantém seus hotéis |
| Área do guia | Ficha profissional, fotos, envio e reenvio após reprovação |
| Administração | Fila de cadastros com correção, aprovação e reprovação com motivo; logs de auditoria e arquivo legado |
| Favoritos | Coração no catálogo salva a hospedagem na conta; aba Favoritos do perfil lista as salvas (site e app) |
| Reservas | Reserva de quarto com total calculado no servidor; rascunho sem quarto; cancelamento sem pagamento em andamento. Pagamento pelo Checkout Pro do Mercado Pago (modo de teste) atrás da chave `PAYMENTS_ENABLED` — veja a seção abaixo |
| Atendimento (SAC) | Chatbot flutuante nas telas logadas, também aberto pelo atalho "Atendimento online (SAC)" do Perfil. Responde com IA (DeepSeek) quando o deploy usa `HOSPEDJA_SAC_AI_ENABLED=true` e a chave `/hospedja/prod/DEEPSEEK_API_KEY` existe no SSM (o deploy confere chave e modelo em `GET /models`, sem gastar tokens); sem isso, ou se a API falhar, responde pelo FAQ local; conversa e mensagens ficam na conta, com auditoria |
| Passeios com guia | **Publicado em 03/12 (`7a54094`).** O cliente pede um passeio na página do guia (com ou sem hospedagem; a reserva de hotel tem o atalho "Contratar guia para esta estadia"); o guia aceita ou recusa na Área do guia (aba Contratações); depois do aceite o cliente paga o passeio pelo mesmo Checkout Pro, em reserva separada. Veja a seção abaixo |
| Android | Mesmo frontend empacotado no APK, falando com a mesma API da AWS |
| Modo escuro | **Publicado em 03/12 (`a03f59c`).** Tema claro, escuro ou do sistema (padrão: segue o aparelho). Sol/lua na barra do desktop e no login/cadastro; seletor Claro/Escuro/Sistema em Perfil → Aparência. A escolha fica só no aparelho (`localStorage`; no app, também `@capacitor/preferences`), sem servidor nem migração. Cobre todas as telas (cliente, profissional e ADMIN), com contraste AA conferido pelo axe nos dois temas. No app, a `MainActivity` informa à página o modo noturno do Android (a WebView do Android 12 com targetSdk 35 não o repassa ao `prefers-color-scheme`). Conferido no Moto G60s (Android 12) com `docs/mobile/test-theme-phone.cjs`, só leitura, inclusive nas telas do ADMIN |
| Depois da reserva | **Publicado em 03/12 (`a03f59c`).** Confirmação no retorno do Mercado Pago (pagamento aprovado) com hotel, quarto, datas com dia da semana, noites, hóspedes, valor pago, endereço com "Abrir no mapa" (link do Google Maps, sem API) e próximos passos; detalhe da reserva (`/app/reservations/:id`) com linha do tempo e "Adicionar ao calendário" (`.ics` gerado no aparelho); aba **Reservas** do gestor (hoje, próximas chegadas, todas com filtro); agenda do guia (hoje, aguardando resposta, próximos e encerrados). Só leituras: sem migração nem GRANT |

**Regras de publicação:** cadastro novo nasce em rascunho e só aparece no catálogo depois da aprovação do ADMIN. Diária, quantidade e situação do quarto mudam na hora. Mudanças de apresentação (textos, endereço, fotos) voltam para aprovação. Edições concorrentes são detectadas pela versão do registro (409) e reenvios repetidos não duplicam operações (`Idempotency-Key`).

## Reserva com pagamento (Mercado Pago, modo de teste)

Publicado em 02/12 (commit `fed0f6a`) com a chave desligada. Plano técnico e o que ficou de fora: `docs/planos/PLANO_MERCADO_PAGO.md`.

| Etapa | Como funciona |
| --- | --- |
| Reserva | O cliente escolhe o quarto na página dele, as datas, os hóspedes e a quantidade. O servidor confere hotel e quarto publicados, capacidade, `quantidade_disponivel` > 0 e no máximo 30 noites, calcula `diária × noites × quantidade` em centavos (sem taxas) e grava `tb_item_reserva` e o total na mesma transação. Preço enviado pelo cliente é recusado (422) |
| Checkout | `POST /api/v1/reservas/:id/checkout` (titular, `Idempotency-Key`). Cria `tb_pagamento` PENDENTE, monta a preferência no servidor (BRL, referência opaca `hj-pag-<id>`, URLs de retorno fixas) e chama o Mercado Pago **fora** da transação. Devolve só a URL do checkout, com host validado. Cliques repetidos reaproveitam a mesma preferência; um clique concorrente recebe 409; falha ou timeout do provedor expira a tentativa. A preferência **vence em 30 minutos** (`expires`/`expiration_date_to`); antes de abrir uma tentativa nova, o servidor confere no Mercado Pago as tentativas anteriores |
| Retorno | `GET /api/v1/pagamentos/retorno?reserva=<id>` só redireciona para `/#/app/payment-status?reserva=<id>`. Os parâmetros do Mercado Pago na URL nunca confirmam nada |
| Confirmação | `GET /api/v1/reservas/:id/pagamento` consulta o Mercado Pago com o Access Token pela referência e só aceita pagamento com a mesma referência, valor, moeda BRL, ambiente esperado (`live_mode`) e recebedor (obrigatório quando `live_mode=true`). Aprovado: pagamento `APROVADO` e reserva `CONFIRMADA` numa transação com a reserva bloqueada, histórico e auditoria (`PAGAMENTO_STATUS_ATUALIZADO`, `RESERVA_CONFIRMADA`). Recusado: `RECUSADO`, e o cliente pode tentar de novo. **Aprovação tardia:** como o comprador pode pagar de novo na mesma página do Mercado Pago depois de uma recusa, a consulta também procura aprovação nas até 5 tentativas anteriores `RECUSADO`/`EXPIRADO` ainda no prazo (1 dia após o vencimento do link); achando, confirma a reserva e expira a tentativa nova. **Link abandonado:** tentativa `PENDENTE` com link vencido há mais de 5 minutos e sem pagamento no provedor passa a `EXPIRADO` (Pix/boleto pendentes seguem `PENDENTE`) |
| Cancelamento | `DELETE /api/v1/reservas/:id` confere o Mercado Pago antes: aprovação confirma a reserva (cancelamento responde 409), link vencido sem pagamento libera o cancelamento e, sem resposta do provedor, responde 503 sem cancelar |
| Limites de uso | Por conta: 10 checkouts e 30 consultas/cancelamentos por minuto (429). Cadastro público: 10 por hora por IP; e-mail ou CPF já usados respondem `409 CADASTRO_INDISPONIVEL` sem dizer qual dado existe |
| Chave | `PAYMENTS_ENABLED=false` por padrão: sem token nada é exigido, a tela de pagamento continua "indisponível" e o checkout responde 503. Ligada, o token vem do SSM (`/hospedja/prod/MP_ACCESS_TOKEN`, SecureString). **Em produção desde 02/12, 17h54**, com a conta vendedora de teste (`live_mode=true` + recebedor). No checkout, quem paga precisa ser uma conta **compradora de teste** do Mercado Pago |
| Meios | Cartão, Pix e boleto liberados no checkout; Pix e boleto ficam pendentes no teste até o Mercado Pago aprovar |

**Limites conhecidos desta versão (decididos para a apresentação):**
- Sem webhook: a confirmação depende de o cliente (ou o ADMIN) abrir a tela de status ou "Verificar pagamento". Pagamento aprovado com o navegador fechado só é registrado na próxima consulta.
- Sem worker de reconciliação, sem estorno, sem cancelamento de reserva paga e sem contestação.
- Disponibilidade por período publicada em 03/12 (`a03f59c`). Aprovação tardia sem disponibilidade ou com restrição vigente marca a reserva para revisão (`requer_revisao`) em vez de confirmá-la; o ADMIN pode encaminhar o estorno.
- Uma conta recebedora (a do grupo), pagamento integral em BRL, sem taxas, sem recebedores múltiplos ou split.
- Timeout depois de o Mercado Pago criar a preferência deixa uma preferência órfã que o cliente nunca recebeu; a tentativa local expira e uma nova é criada.
- Links criados antes de 03/12 (sem validade no Mercado Pago) expiram localmente 1 dia após a criação e seguem conferidos por 30 dias. Pagamento feito num link antigo depois de a reserva ser cancelada ou já paga por outra tentativa não é estornado automaticamente (sem estorno nesta versão); a validade de 30 minutos reduz essa janela.
- O cadastro público ainda permite inferir, com tentativas limitadas, que um e-mail ou CPF existe; eliminar isso exige confirmação de e-mail, fora do recorte.
- No app Android o checkout abre no navegador do aparelho; depois de pagar, o cliente volta ao app e usa "Verificar pagamento".

## Passeio com guia (publicado em 03/12)

Regras decididas pelo responsável em 03/12/2026. Rotas e permissões em `docs/ROTAS_E_PERMISSOES.md`.

| Etapa | Como funciona |
| --- | --- |
| Solicitação | `POST /api/v1/passeios` cria uma **reserva própria do passeio** (`tb_reserva` PENDENTE, sem quarto, check-in = data do passeio) e a contratação em `tb_reserva_guia` (PENDENTE), na mesma transação auditada (`PASSEIO_SOLICITADO`). O valor é a diária do guia, lida no servidor e congelada; preço enviado pelo cliente é recusado. Só guias internos (com conta para aceitar), aprovados, ativos, publicados e com diária; o catálogo indica `contratavel`. Data de amanhã até 180 dias; no máximo 5 solicitações pendentes por cliente; `Idempotency-Key` obrigatória |
| Aceite | O guia aceita ou recusa em `/guias/me/contratacoes`. O aceite bloqueia a linha do guia (`FOR UPDATE`): um passeio por dia, e as outras solicitações pendentes do mesmo dia são recusadas automaticamente. Aceites concorrentes no mesmo dia: um confirma, o outro recebe 409 (teste com MySQL real) |
| Pagamento | Só depois do aceite (antes: 409 `AGUARDANDO_ACEITE_GUIA`), pelo mesmo Checkout Pro e com as mesmas conferências da reserva de quarto. Aprovado confirma a reserva do passeio. O dinheiro vai para a conta recebedora do grupo |
| Cancelamento | O cliente cancela pelo `DELETE /reservas/:id` (mesmas regras de pagamento); a contratação é encerrada junto. O guia pode liberar a data só antes de qualquer tentativa de pagamento. Pago, não cancela (sem estorno) |
| Privacidade | Antes do pagamento, o guia vê só o primeiro nome do cliente, a data, as pessoas e a mensagem; depois do pagamento, cliente e guia veem nome, e-mail e telefone um do outro. Nunca CPF |

**Limites conhecidos (fora do recorte):**
- **Repasse ao guia:** o pagamento cai na conta do grupo; o repasse fica para a próxima rodada (`docs/planos/PLANO_REPASSE_GUIAS.md`).
- Sem estorno, sem cancelamento de passeio pago e sem desistência do guia depois que o cliente iniciou o pagamento.
- Sem aviso por e-mail: o guia precisa abrir a Área do guia para ver os pedidos. Solicitação sem resposta só expira na data do passeio (aparece como "Data passada").
- Uma solicitação aceita e não paga mantém o dia do guia ocupado até o cliente cancelar ou o guia liberar (antes de o cliente iniciar o pagamento).
- Status `CONCLUIDA` não é aplicado automaticamente; não há avaliação do guia nem passeio de vários dias numa só solicitação.
- Guias externos (sem conta) continuam só no catálogo.
- **Deploy:** exige GRANT de escrita em `tb_reserva_guia` para `hospedja_app` (fase `migrate` com snapshot antes; o preflight bloqueia sem ele). Não há mudança de schema. Aplicado em produção em 03/12.
- Em produção, só guias internos com conta e diária aparecem como contratáveis; o cadastro desses guias é feito pelos responsáveis, não por IA.

## Depois da reserva (publicado em 03/12)

Decisões do responsável em 03/12/2026. Rotas em `docs/ROTAS_E_PERMISSOES.md`.

| Tela ou rota | Como funciona |
| --- | --- |
| Confirmação (cliente) | No retorno do Mercado Pago com pagamento `APROVADO` e reserva confirmada, a tela comemora (animação curta, desligada com `prefers-reduced-motion`) e mostra hotel, quarto, check-in e check-out com dia da semana e horários do hotel, noites, hóspedes, valor pago, número e protocolo, endereço completo, telefone e e-mail do hotel, próximos passos e os botões "Ver minha reserva", "Adicionar ao calendário", "Contratar guia para esta estadia" e "Voltar ao início". Passeio: guia, data, horário e contato do guia. `PENDENTE`, `RECUSADO` e `EXPIRADO` mantêm as mensagens anteriores |
| `GET /reservas/:id` | Ganha `hospedagem` (hotel, horários, bairro/cidade/UF) e `pago_em`. **Endereço completo e contato do hotel só em reserva paga** (`CONFIRMADA`/`CONCLUIDA`); antes, só bairro, cidade e UF, como no catálogo |
| Detalhe da reserva | `/app/reservations/:id`: situação, contagem ("Em 10 dias"), cartão da estadia ou do passeio, linha do tempo (Reserva feita → Pagamento aprovado → Check-in → Estadia concluída; passeio: Solicitado → Aceito → Pago → Dia do passeio), próximos passos e calendário (`.ics` RFC 5545 gerado no navegador). A lista ganhou "Ver detalhes" |
| Reservas do hotel (gestor) | `GET /minhas-hospedagens/:hotelId/reservas`, só leitura: gestor com vínculo ativo ou ADMIN (outro hotel: 404). Filtros de período (até 366 dias) e situação; até 100 reservas. Nome completo, e-mail, telefone e observações do hóspede **só nas reservas pagas**; nas demais, o primeiro nome. Nunca CPF. Aba "Reservas" com Chegadas hoje, Saídas hoje, Hospedados agora, Próximas chegadas (14 dias) e Todas |
| Agenda do guia | A aba Contratações agrupa Hoje, Aguardando sua resposta, Próximos passeios e Passados/encerrados. Passeio pago tem próximos passos (combinar o ponto de encontro pelo contato) e calendário. Não mostra onde o cliente está hospedado (decisão: não cruzar dados) |

**Limites conhecidos (fora do recorte):**
- Check-in e conclusão **não são registrados**: a linha do tempo os prevê pelas datas. O gestor não marca chegada, conclusão nem "não compareceu".
- Não há ponto de encontro do passeio no banco: o texto orienta combinar pelo contato.
- Sem e-mail de confirmação (o SES está em sandbox).
- O endereço exibido é o de `tb_endereco`, gravado no envio do cadastro do hotel; uma alteração em análise só aparece depois de reenviada.
- Política de cancelamento é a regra atual do sistema (reserva paga não cancela pelo app, sem estorno), sem política por hotel.
- No app Android, o `.ics` é baixado pelo WebView; abrir na agenda depende do aparelho.
- **Deploy:** nada além do deploy normal (sem migração, sem GRANT; só leituras).

## Modelado × implementado

| Grupo de tabelas | Situação |
| --- | --- |
| Usuários, endereços, hotéis, endereço do hotel, gestores, tipos de quarto, guias | **Em uso** |
| Fotos de hotel, quarto e guia; solicitações; recuperação de senha; idempotência | **Em uso** (migração 005) |
| Reservas, itens, histórico de status, pagamentos, ocorrências | **Em uso**; cobrança só no modo de teste do Mercado Pago, com a chave ligada |
| Logs por domínio, controle e reconciliação da auditoria | **Em uso** |
| Favoritos | **Em uso** (API `/api/v1/favoritos`) |
| Atendimento e mensagens (SAC) | **Em uso** pelo chatbot em modo FAQ (`/api/v1/chatbot`); atendimento por operador ainda não |
| Pesquisas, avaliações, penalidades | **Só modelado** |
| Disponibilidade por datas, webhook, reconciliação, estorno | **Planejado**, fora desta entrega |

## Qualidade

<!-- Números finais atualizados após a publicação de 02/12/2026. -->
| Conjunto | Resultado |
| --- | --- |
| Backend unitário/HTTP (Jest) | 656 testes, 43 suítes |
| Frontend unitário | 38 testes |
| Navegador com respostas simuladas (Playwright) | 58 testes (ViaCEP sempre simulado) |
| Navegador → API → MySQL reais (homologação local) | 4 testes: cadastro com fotos, aprovação, catálogo, gestor |
| Fluxo HTTP completo com MySQL 8.4 real | 13 cenários, também com uma conta com as mesmas permissões da produção |
| Áreas profissionais, fotos e senha com MySQL 8.4 real | 14 + 17 cenários |
| Simulação do script de deploy | 8 cenários |
| Especificação OpenAPI | Validada (openapi-spec-validator) |

## Limites conhecidos e o que um produto real exigiria

| Limite atual | Em um produto real |
| --- | --- |
| Endereço por IP público (`44.201.28.10`), com certificado de 6 dias renovado automaticamente | Domínio próprio e IP Elástico |
| Deploy por pacote do commit enviado via SSM | Pipeline de entrega contínua a partir da `main` |
| Backup automático de 1 dia mais snapshots manuais antes de cada migração; restauração não ensaiada | Retenção maior e ensaio periódico de restauração |
| SES em modo sandbox: envia só para o e-mail verificado | Domínio verificado e saída do sandbox |
| Fotos em volume da EC2 | S3 com CDN |
| Servidor recusa foto acima de 16 MP (mensagem específica: 413 `FOTO_MUITO_GRANDE`); o site e o app recomprimem no aparelho fotos acima de 2 MiB ou de 12 MP (até 2560 px, JPEG) e dão 2 minutos ao envio, então câmeras de celular e conexões lentas funcionam. HEIC só funciona se o navegador souber abrir | Também aceitar resoluções maiores direto no servidor; upload direto para S3 com URL assinada |
| APK de depuração (debug) | Build de release assinado |
| Consulta de CEP pelo ViaCEP, serviço gratuito sem SLA; se ele falhar, o endereço é preenchido à mão | Provedor contratado ou proxy próprio com cache e monitoramento |
| Sessão de 1 hora sem renovação | Refresh token |
| Disponibilidade por datas implementada na branch de busca, ainda sem publicação; SAC só com chatbot (FAQ), sem atendimento por operador | Próximos incrementos já planejados (`docs/planos/`) |
| Pagamento só em modo de teste, confirmado por consulta ativa (sem webhook, reconciliação ou estorno) | Webhook assinado, worker de reconciliação, estorno e credenciais de produção |
| Check-in e conclusão da hospedagem não são registrados (a linha do tempo usa as datas); sem e-mail de confirmação | Registro de check-in/check-out pelo hotel e avisos por e-mail/push |
| Modo escuro: a escolha de tema fica no aparelho e não acompanha a conta; a splash e a barra de status do app continuam roxas nos dois temas; fotos sem ajuste de brilho | Preferência sincronizada na conta e splash/barra de status com versão escura |


## Busca (publicada em 03/12/2026)

Busca de hospedagens no servidor por cidade/UF/bairro, datas e 1 a 50 hóspedes. Sugestões vêm somente dos hotéis publicados (até 8, sem acento/caixa, espera de 250 ms no cliente). Barra em pílula no desktop; no celular, diálogo em tela cheia com etapas Onde → Quando → Quem e datas nativas. Categoria continua filtrando o resultado. A oferta mostra diária do grupo, total do período e número de quartos; datas e hóspedes seguem até a reserva. A busca de guias permanece igual.

Ocupação: sobreposição `checkin < fim AND checkout > inicio` (saída e nova entrada no mesmo dia são permitidas). Reservas CONFIRMADA/CONCLUIDA ocupam sempre; PENDENTE ocupa quando criada há menos de 60 minutos ou quando possui pagamento PENDENTE criado há menos de 35 minutos (link de 30 minutos mais folga). Cálculo em UTC. Criação e checkout bloqueiam os tipos de quarto na transação e reconferem a vaga (409 `QUARTO_SEM_VAGA`); criação limitada a 10/min por conta. Na busca, quartos livres = `quantidade_disponivel` cadastrada menos a ocupação do período; a coluna não é decrementada.

Histórico na conta: até 5 buscas distintas na `tb_pesquisa` existente, só destino escolhido, datas e hóspedes, nunca texto livre. Apenas a própria conta consulta/apaga. Registro e limpeza são transações auditadas no domínio USUARIO, sem destino/datas no log; falha de auditoria retorna 503. Sem login a busca funciona, sem persistência. Só buscas com destino e datas entram no histórico; buscas vencidas não aparecem.

Deploy exige **GRANT de escrita em `tb_pesquisa`**, fase `migrate` com snapshot, sem alteração de schema. Tabela incluída no deploy e no preflight. Nenhum merge ou deploy executado nesta implementação.

Testes e capturas com dados fictícios: [relatório de validação da busca](evidencias/busca/README.md).

Limites conhecidos:

- Pix ou boleto aprovado depois da janela de 35 minutos pode causar overbooking; não existe estorno automático.
- Aprovação tardia em um link antigo também pode confirmar após a liberação da vaga.
- Não há calendário por quarto individual: a disponibilidade é por tipo e quantidade.
- A busca inicial deixa de procurar por nome do hotel; Favoritos mantém o filtro textual.
- Histórico exige login e só guarda buscas com destino e período completos.
- A busca considera até 5.000 hotéis e 5.000 tipos publicados por consulta; catálogos maiores exigem paginação da leitura no servidor.
