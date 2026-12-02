# Plano técnico — integração Mercado Pago

**Estado em 02/12/2026: recorte de demonstração implementado** na branch `feat/reserva-pagamento` (Checkout Pro via Preferences API, credenciais de **teste**, sem webhook). O plano original, de 30/11/2026, segue abaixo como referência de segurança.

## 0. O que foi feito e o que falta

| Etapa | Situação |
| --- | --- |
| P0 — reserva cobrável | **Feito em parte.** Quarto, hotel publicados, capacidade, `quantidade_disponivel` > 0, até 30 noites e total em centavos calculado no servidor, gravado com `tb_item_reserva` na mesma transação; checkout recusa rascunho sem total (409). **Falta:** cotação versionada com validade, disponibilidade por datas e retenção de estoque com expiração, regra de pagamento até 7 dias antes |
| P1 — configuração e SDK | **Feito.** Sem SDK: `fetch` encapsulado em `src/integrations/mercadopago.client.js` (sem dependência nova). `PAYMENTS_ENABLED`, `MP_ACCESS_TOKEN`, `MP_EXPECTED_LIVE_MODE`, `MP_EXPECTED_COLLECTOR_ID` e `MP_TIMEOUT_MS` em `src/config/env.js`; o token só é exigido com a chave ligada. Token em `/hospedja/prod/MP_ACCESS_TOKEN` (SecureString), lido pelo `aws/deploy-ec2.sh` só com a chave ligada. Aplicação, contas de teste e parâmetro no SSM criados em 02/12/2026. As credenciais de teste novas começam com `APP_USR-` (conta vendedora de teste) e o Mercado Pago marca esses pagamentos com `live_mode=true`: nesse caso o deploy usa `HOSPEDJA_MP_LIVE_MODE=true` e é **obrigatório** `HOSPEDJA_MP_COLLECTOR_ID` (User ID da conta vendedora de teste), para que só pagamentos recebidos por ela confirmem reservas. O log `mercadopago_payment_divergent` traz só os nomes das conferências que falharam |
| P2 — migrações | **Sem migração.** `external_reference` = `hj-pag-<id_pagamento>`; a tentativa (estado, preferência e URL) fica em `tb_idempotencia_profissional` (operação `RESERVA_CHECKOUT:<id>`); `transacao_externa_id` (UNIQUE) é preenchido na confirmação. O preflight e o `deploy-aws-p7.py` passaram a exigir escrita em `tb_reserva`, `tb_reserva_status`, `tb_item_reserva`, `tb_pagamento` e `tb_pagamento_status`. **Falta:** `tb_checkout_tentativa`, `tb_webhook_recebido` e controle de estornos |
| P3 — preferência e checkout | **Feito.** `POST /reservas/:id/checkout`, titular, `Idempotency-Key`; reserva bloqueada na fase local; chamada ao provedor fora da transação; host do `init_point` validado; cliques repetidos reaproveitam a preferência pendente, clique concorrente recebe 409, timeout expira a tentativa |
| P4 — webhook | **Fora do recorte.** A confirmação é por consulta ativa (`GET /reservas/:id/pagamento`) |
| P5 — estados e retorno | **Feito para aprovado, pendente e recusado.** Retorno por `/api/v1/pagamentos/retorno`, que só redireciona; a tela consulta o backend. Conferência de referência, valor, moeda, ambiente e recebedor. **Falta:** `cancelled` próprio, `refunded`, `charged_back` |
| P6 — testes e publicação | **Testes feitos** (unitários, HTTP, MySQL real, Playwright e script de deploy). **Falta:** publicação autorizada, compra de teste de ponta a ponta e worker de reconciliação |

Limites conhecidos desta versão: `docs/ESTADO_ATUAL.md`, seção "Reserva com pagamento".

## 1. Decisão de integração e limites

Adotar inicialmente **Checkout Pro via Preferences API, com redirecionamento externo**. A preferência é criada no backend e devolve o endereço do checkout. Essa escolha atende ao objetivo de preferência/checkout sem coletar cartão no HospedJá. A documentação atual também apresenta Checkout Pro via Orders API: não misturar os contratos, recursos e notificações dessas duas modalidades. Reavaliar a modalidade na abertura da implementação. [Referência oficial Preferences](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/overview), [esquema de redirecionamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/opening-schema).

Premissa de negócio proposta: uma conta recebedora da aplicação, moeda BRL e pagamento integral. Se hotéis/guias forem recebedores diferentes, elaborar antes outro desenho de marketplace, OAuth/split e conciliação; não adaptar repasses com transferências manuais implícitas.

O projeto hoje tem `src/services/payment.service.js`, `tb_pagamento` e `tb_pagamento_status`, mas apenas lançamentos administrativos preliminares. `tb_pagamento.provedor='MERCADO_PAGO'` no schema não comprova uma transação externa. Rascunhos atuais têm total zero e não vinculam quarto: **não criar checkout cobrando esses registros diretamente**.

## 2. Etapa P0 — completar a reserva que será cobrada

1. Implementar escolha de hospedagem/quarto, datas, hóspedes e itens de reserva no backend.
2. Criar cotação calculada no servidor, com versão e validade; persistir diárias, taxas, moeda e total como snapshot financeiro. Trabalhar com centavos inteiros nos cálculos e conversão validada para `DECIMAL(12,2)` no banco.
3. Implementar disponibilidade e retenção temporária de estoque, com expiração e concorrência testadas. Definir como reagir a pagamento aprovado depois da expiração.
4. Formalizar a regra acadêmica de pagamento até sete dias antes da chegada: fuso, limite exato, reservas próximas da chegada, meios assíncronos, expiração e aprovação tardia. Persistir a data limite calculada; não manter essa regra apenas no navegador.
5. Definir estados e política de cancelamento/estorno. Separar “pedido de estorno”, “estorno confirmado” e “reserva cancelada”; nenhuma resposta de navegação confirma cobrança.
6. Acrescentar invariantes: apenas proprietário/ADMIN acessa cobrança; reserva cancelada/expirada não inicia tentativa; uma tentativa pertence a uma versão de cotação; impedir pagamento duplicado e confirmação sem estoque.

**Aceite P0:** total não pode ser enviado livremente pelo cliente; duas reservas concorrentes não consomem a mesma última vaga; rascunho sem cotação recebe 409 no futuro endpoint de checkout.

## 3. Etapa P1 — configuração manual e SDK

Responsável pela conta deverá:

1. Criar/selecionar aplicação no painel Mercado Pago Developers e habilitar Checkout Pro conforme o produto escolhido.
2. Preparar vendedor/comprador de teste e credenciais adequadas ao cenário de teste da aplicação. Confirmar a orientação vigente; o prefixo do token sozinho não identifica com segurança o ambiente.
3. Definir origem HTTPS estável para homologação e produção. URLs de retorno e webhook não devem apontar a `localhost` em configuração pública; usar homologação HTTPS ou túnel controlado durante testes.
4. Guardar Access Token e segredo de assinatura somente em cofre/SSM SecureString. Proposta: `/hospedja/{ambiente}/MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`; conceder leitura apenas à role da aplicação. Não copiar segredos para chat, Git, screenshots ou variáveis `VITE_`.
5. Separar as aplicações/configurações de teste e produção, com recebedor esperado e segredo de webhook por ambiente.

No desenvolvimento futuro, instalar `mercadopago` no backend com versão exata revisada, atualizar lockfile e auditoria npm. Criar `src/integrations/mercadopago.client.js`, encapsulando `MercadoPagoConfig`, `Preference` e `Payment`. O Access Token autentica operações do servidor. [SDK e ambiente oficiais](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/configure-development-enviroment), [repositório oficial Node.js](https://github.com/mercadopago/sdk-nodejs).

Propor validações em `src/config/env.js` para `PAYMENTS_ENABLED`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `MP_EXPECTED_COLLECTOR_ID`, `MP_EXPECTED_LIVE_MODE`, `APP_PUBLIC_URL` e `MP_NOTIFICATION_URL`. Falhar no startup quando pagamentos estiverem habilitados e faltar uma configuração obrigatória. Não exigir esses segredos quando a funcionalidade estiver desligada.

O redirecionamento por `init_point` pode dispensar SDK de pagamento no frontend. Se for escolhido Wallet Brick, a Public Key é pública e deve ser separada dos segredos; revisar a CSP para os hosts estritamente necessários à modalidade adotada.

## 4. Etapa P2 — migrações e modelo financeiro

Planejar migração aditiva, com backup e preflight novos. Não sobrescrever lançamentos preliminares históricos como se fossem pagamentos reais.

| Estrutura proposta | Conteúdo e restrições |
| --- | --- |
| `tb_checkout_tentativa` | UUID local; reserva e versão da cotação; valor/moeda esperados; ambiente; preferência externa; URL validada; estado local; chave de idempotência UNIQUE; criação, expiração e última reconciliação |
| `tb_pagamento` | Manter registro de transação efetiva; identificar origem PRELIMINAR/EXTERNA e ambiente; referência à tentativa; ID externo UNIQUE por provedor/ambiente; valor/moeda/status confirmados; `status_detail` sanitizado; data de atualização do recurso externo |
| `tb_pagamento_status` | Histórico de transições reais; origem WEBHOOK/RECONCILIACAO/OPERADOR; chave do evento e motivo sem payload sensível |
| `tb_webhook_recebido` | Recepção durável; ID do evento quando houver; recurso; request/correlation ID; hash do conteúdo mínimo; estado PENDENTE/PROCESSANDO/CONCLUIDO/ERRO; tentativas e próximo processamento |
| Controle de estornos | ID externo de estorno UNIQUE, valor solicitado/confirmado, motivo, estado, vínculo com pagamento e idempotência |

Uma preferência pode gerar tentativas de pagamento distintas: não usar `preference_id` como se fosse `payment_id`. Reservas podem ter pagamentos recusados e nova tentativa; não impor UNIQUE somente por `id_reserva` em todas as transações. Impor a política de “uma cobrança ativa por cotação” no fluxo transacional e reconciliar ambiguidades.

Preservar os IDs externos como strings, assim como BIGINTs do projeto. Não registrar dados completos do cartão, token de cartão, Access Token, assinatura secreta ou payload irrestrito do provedor.

## 5. Etapa P3 — criação da preferência e checkout

Adicionar rotas propostas:

| Rota | Autorização e função |
| --- | --- |
| `POST /api/v1/reservas/:id/checkout` | Proprietário/ADMIN; cria ou reutiliza tentativa válida; exige chave de idempotência |
| `GET /api/v1/reservas/:id/pagamento` | Proprietário/ADMIN; devolve status local e informação pública de acompanhamento |
| `POST /api/v1/webhooks/mercadopago` | Sem JWT de usuário; exige assinatura do provedor e proteção contra abuso |

Passo a passo do serviço `checkout.service.js`:

1. Validar ID, proprietário, cotação, estoque retido, prazo e estado com transação e bloqueio da reserva.
2. Criar tentativa local com UUID e estado INICIANDO ou reutilizar a tentativa correspondente à mesma chave/cotação. Requisição repetida deve recuperar o resultado persistido.
3. Confirmar a transação curta e chamar o provedor fora do bloqueio de banco. Não segurar conexão/lock durante uma chamada de rede.
4. Montar no servidor `items`, quantidade e preço a partir da cotação persistida; incluir `currency_id='BRL'`, `external_reference` opaca da tentativa, vencimento coerente com estoque/prazo, `back_urls` e `notification_url` controladas. Nunca aceitar do cliente URL de retorno arbitrária ou preço final.
5. Criar a preferência pelo adaptador `Preference.create`. Persistir ID e checkout URL retornados antes de responder ao frontend. [Campos oficiais da preferência](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/create-payment-preference).
6. Em timeout, marcar RESULTADO_DESCONHECIDO e reconciliar pela referência; não criar outra preferência cegamente. Usar uma chave estável quando o endpoint/SDK escolhido suportar idempotência e comprovar esse suporte com teste; a proteção local por UNIQUE é obrigatória mesmo assim.
7. Validar a URL retornada contra hosts do checkout configurados para o ambiente; devolver somente ID local, estado e URL pública. O frontend desabilita clique duplo e redireciona para essa URL.
8. Manter o endpoint administrativo preliminar separado, explicitamente identificado ou desabilitado no fluxo comercial. Cliente não pode fabricar pagamento aprovado usando a rota antiga.

Arquivos previstos: `checkout.routes.js`, `checkout.controller.js`, `checkout.service.js`, `mercadopago.client.js`, repositório de tentativas e schemas Zod. Registrar contratos e respostas 201/200, 401, 403, 409, 422 e 503 no OpenAPI.

## 6. Etapa P4 — webhook autenticado e processamento confiável

Cadastrar no painel a URL HTTPS exata e os eventos de pagamento. A assinatura chega por `x-signature`; a documentação do SDK Node apresenta `WebhookSignatureValidator`, que usa também `x-request-id` e `data.id`. Fixar versão e testar sua API real antes de usar. Se necessário, implementar HMAC-SHA256 conforme a documentação, com comparação em tempo constante. [Notificações oficiais](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications).

Fluxo proposto, dividido em recepção e processamento:

1. Registrar a rota com parser/configuração compatíveis com a validação oficial. A assinatura descrita usa um manifesto de campos; não inventar assinatura do JSON bruto. Validar tipos, tamanho e unicidade dos campos de query para evitar interpretações ambíguas. Conferir coerência entre ID assinado e recurso informado no corpo.
2. Validar assinatura e janela de timestamp segundo política documentada e comportamento vigente das retransmissões. Ausência/invalidez retorna 401; dados inválidos retornam 400. Tratar tópico conhecido sem processá-lo como pagamento de outro tipo.
3. Persistir recepção mínima de modo idempotente. Combinar ID de notificação quando houver com tipo, recurso e atualização para deduplicar o mesmo evento; **não deduplicar apenas por `payment_id`**, pois o mesmo pagamento muda de estado.
4. Responder 200/201 somente após persistir a recepção ou reconhecê-la como já persistida. Se a gravação durável falhar, retornar 5xx para permitir nova entrega. Processamento posterior precisa de worker recuperável, não de uma Promise esquecida após enviar a resposta.
5. O worker consulta `Payment.get` ou o endpoint equivalente oficial pelo ID do recurso, usando credencial do servidor. Nunca baixar uma URL arbitrária recebida no payload.
6. Conferir recebedor esperado, ambiente `live_mode`, referência local, valor, moeda e vínculo com a reserva. Divergência vai para revisão/conciliação; não confirma hospedagem.
7. Em transação, bloquear tentativa/pagamento/reserva na mesma ordem utilizada pelos demais fluxos; atualizar estado, histórico e auditoria apenas quando houver transição efetiva. Evitar duplicação diante de workers concorrentes.
8. Consultar o estado atual do recurso e controlar a data de atualização para não regredir uma aprovação com notificação antiga. Um pagamento pode posteriormente sofrer estorno/contestação; “aprovado” não torna todos os estados futuros imutáveis.
9. Repetir falhas transitórias com espera progressiva, limite e fila de revisão. Criar reconciliação periódica de tentativas pendentes/desconhecidas; ela reusa o mesmo serviço de aplicação de estado.

O tempo limite e o calendário de retransmissões devem ser conferidos na documentação na implementação. O objetivo interno é confirmar a recepção rapidamente, mantendo todo o trabalho financeiro recuperável. Simulações de webhook e compras de teste são validações diferentes: a documentação consultada informa que pagamentos com credenciais de teste não enviam essas notificações automaticamente; usar o simulador do painel e testes controlados do consumidor, sem declarar cobertura só pela tela de sucesso. [Teste oficial de compras](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases), [comportamento de notificações](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications).

## 7. Etapa P5 — estados e retorno ao aplicativo

Mapeamento inicial a validar com o produto e estados vigentes do provedor:

| Estado do provedor | Tratamento local proposto |
| --- | --- |
| `pending`, `in_process`, `authorized` | PENDENTE/processamento; autorização não é captura confirmada |
| `approved` | APROVADO somente após validar recebimento, valor, moeda, referência, estoque e política de prazo |
| `rejected` | RECUSADO; nova tentativa explícita, sem alterar um pagamento diferente já aprovado |
| `cancelled` | Estado próprio CANCELADO a acrescentar; não confundir com reserva cancelada |
| `refunded` | ESTORNADO após conferir os valores; estorno parcial requer saldo e histórico próprios |
| `charged_back` | CONTESTADO, com revisão e fluxo operacional; não converter automaticamente em estorno voluntário |

Configurar três URLs de retorno controladas: sucesso, pendência e falha. Para o HashRouter atual, preferir uma rota backend HTTPS como `/pagamentos/retorno`, que valida os parâmetros permitidos e redireciona para `/#/app/payment-status?...` usando somente referência opaca local. Não embutir token de usuário no redirect. [Retornos oficiais](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/configure-back-urls).

A tela futura consulta o backend autenticado, oferece nova consulta e mostra estado real. Se o usuário retornar sem sessão da aba, pedir login e restaurar o destino autorizado. Parâmetros `status`, `collection_status` ou `payment_id` do navegador são apenas sinais para consulta; não alteram banco. Um comprador pode pagar e fechar o navegador antes do retorno: o webhook/reconciliação deve concluir o fluxo independentemente.

## 8. Etapa P6 — testes e publicação

Criar testes unitários do adaptador e estados; HTTP de autenticação/assinatura; MySQL para transações/deduplicação; Playwright para redirecionamento e leitura real de status. Casos mínimos:

- Preço adulterado, reserva alheia, vencida, cancelada ou sem cotação/estoque.
- Cliques concorrentes, mesma chave de idempotência, timeout antes/depois da criação externa e resposta perdida.
- Webhook ausente/inválido, ID divergente, tópico desconhecido, repetido, atrasado e fora de ordem.
- Valor/moeda/recebedor/ambiente incorretos; reprocessamento após queda entre recepção e processamento.
- Pagamento aprovado após expirar estoque; cancelamento concorrente com aprovação; múltiplas tentativas, cobrança duplicada e revisão operacional.
- Retorno adulterado, retorno sem webhook, webhook sem retorno, sessão encerrada e nova autenticação.
- Pendência assíncrona, recusa, aprovação, estorno parcial/total e contestação, conforme modalidade realmente habilitada.

Usar contas e cartões oficiais de teste conforme a aplicação; nunca cartões reais em fixtures. [Compras de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases).

Publicar primeiro em homologação: snapshot → migração aditiva → credenciais/configurações por ambiente → worker e reconciliação → backend/frontend com flag desligada → testes assinados → habilitação controlada. O rollback desliga novos checkouts, mas mantém a recepção/reconciliação de pagamentos já iniciados. A aprovação de produção exige responsável pela conta confirmar recebedor, URLs e operação de estorno.

**Aceite final:** não há confirmação pelo redirect; duplicatas não geram cobrança/transição dupla; estados sobrevivem a reinício; diferenças são conciliáveis; valores fecham entre cotação, provedor e banco; segredos não aparecem no navegador/logs; operação tem alertas e procedimento de suporte. Só então substituir a tela atual de pagamentos indisponíveis.
