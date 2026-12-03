# Plano: repasse do pagamento do passeio ao guia

**Situação em 03/12/2026:** o passeio com guia é pago pelo Checkout Pro do Mercado Pago (modo de teste). O dinheiro vai para a **conta recebedora do grupo**, a mesma da hospedagem, e não há repasse ao guia no sistema. Este plano descreve como o pagamento pode chegar ao guia numa próxima rodada. **Nada aqui está implementado.**

## 1. Objetivo e restrições

- O guia recebe o valor do passeio na própria conta. O HospedJá pode reter uma comissão, se o grupo decidir.
- Continuam valendo as regras do pagamento atual (`docs/planos/PLANO_MERCADO_PAGO.md`):
  - total calculado no servidor;
  - conferência de referência, valor, moeda, ambiente e recebedor;
  - nenhum dado de cartão passa pelo HospedJá.
- Segredos de terceiros (tokens dos guias) nunca vão para o banco em texto puro, nem para logs ou auditoria.
- Migração só aditiva, com snapshot do RDS e GRANT para `hospedja_app`.

## 2. Opções

| Opção | Como funciona | Prós | Contras |
| --- | --- | --- | --- |
| **A. Marketplace com split do Mercado Pago (recomendada)** | Cada guia conecta a própria conta Mercado Pago ao HospedJá por OAuth. A preferência do passeio é criada **com o token do guia** e uma comissão da plataforma (`marketplace_fee`). O pagamento cai na conta do guia, e a comissão, na do HospedJá | O dinheiro nunca passa pela conta do grupo. Estorno e contestação ficam com o vendedor real. Sem repasse manual | Exige aplicação Mercado Pago configurada como marketplace, fluxo OAuth com renovação de token e guarda segura dos tokens. O recebedor conferido passa a ser o guia de cada passeio |
| B. Repasse manual registrado | O pagamento continua na conta do grupo. O ADMIN registra no sistema cada repasse feito fora dele (PIX ao guia), com data e comprovante | Simples, sem integração nova | Operação manual e sujeita a erro. O grupo vira intermediário financeiro. Não escala |
| C. Transferência automática pela API | O servidor transfere ao guia depois da aprovação | Automático | Depende de produto de transferências disponível para a conta e de chave PIX do guia. Também mantém o grupo como intermediário |

**Recomendação:** A, com B como plano de contingência enquanto um guia não tiver conectado a conta. Antes de implementar, conferir na documentação oficial atual do Mercado Pago os nomes dos campos e o fluxo de marketplace e OAuth, e testar só com contas de teste.

## 3. Desenho da opção A

### 3.1 Conectar a conta do guia (OAuth)
1. Na Área do guia, o botão "Receber pelo Mercado Pago" leva à autorização do Mercado Pago, com `state` aleatório de uso único ligado à sessão.
2. O retorno (`/api/v1/guias/me/mercadopago/retorno`) confere o `state` e troca o `code` pelo token do guia no servidor.
3. Guardar:
   - `user_id` do Mercado Pago do guia (o recebedor esperado);
   - tokens **cifrados** com chave do KMS (ou só no SSM, por guia);
   - validade dos tokens.

   Nunca devolver os tokens ao navegador.
4. Renovar o token antes de vencer. Se a renovação falhar, o guia fica "sem conta conectada" e não aceita novos passeios pagos.

### 3.2 Dados (migração aditiva 006)
- `tb_guia_recebimento`:
  - `id_guia` (único) e `mp_user_id`;
  - `token_cifrado`, `refresh_cifrado` e `expira_em`;
  - `conectado_em` e `revogado_em`.
- Em `tb_pagamento`, colunas opcionais:
  - `recebedor_id` (o `collector_id` esperado naquela tentativa);
  - `comissao`, em centavos, calculada no servidor.
- GRANT de escrita em `tb_guia_recebimento` (preflight e `deploy-aws-p7.py`, como em `tb_reserva_guia`).

### 3.3 Checkout do passeio
- Só oferecer o passeio de guia **conectado**. Sem conta conectada, o catálogo indica "não recebe pagamentos online".
- Na preparação (`checkout.service.js#prepare`), para reserva de passeio:
  - criar a preferência com o token do guia;
  - `marketplace_fee` = comissão do HospedJá (percentual definido pelo grupo, arredondado em centavos no servidor);
  - gravar `recebedor_id` na tentativa.
- A confirmação (`validPayments`) passa a conferir o `collector_id` contra o `recebedor_id` **da tentativa**, e não contra a variável global. A consulta usa o token do guia.
- A hospedagem continua igual, com a conta do grupo.

### 3.4 Webhook e reconciliação
- Webhook assinado do Mercado Pago para pagamentos de marketplace, com reconciliação periódica. Hoje a confirmação depende de o cliente abrir a tela de status.

### 3.5 Cancelamento e estorno
- Definir a política: até quantas horas antes o cliente cancela com estorno total ou parcial, e o que acontece se o guia desistir depois de pago.
- Estorno pela API do Mercado Pago com o token do guia, auditado (`PAGAMENTO_ESTORNO`, já previsto no catálogo).

## 4. Auditoria e segurança
- Eventos novos:
  - `GUIA_RECEBIMENTO_CONECTADO` e `GUIA_RECEBIMENTO_REVOGADO`, sem tokens;
  - `PAGAMENTO_ESTORNO` passa a `CURRENT`.
- Tokens fora de logs, auditoria, evidências e checksums. Teste que procura por eles nas respostas e nos logs.
- Desconectar a conta revoga o token no Mercado Pago e bloqueia novos checkouts do guia.

## 5. Testes
- Unitários: preferência com `marketplace_fee`, conferência do recebedor por tentativa, renovação e falha de token, IDOR no OAuth (`state` de outro usuário).
- MySQL real: tokens gravados cifrados, concorrência de conexão e desconexão, migração 006 aditiva e GRANT no preflight.
- Playwright: conectar conta (provedor simulado) e passeio de guia sem conta.
- Nenhum teste chama o Mercado Pago real: só cliente simulado e, manualmente, contas de teste.

## 6. Contingência (opção B) até lá
- Registro manual de repasse pelo ADMIN (`tb_repasse_guia`: passeio, valor, data, forma, observação sem dados bancários), com auditoria.
- Relatório "passeios pagos sem repasse" para o ADMIN.

## 7. Deploy previsto
- Snapshot do RDS, fase `migrate` (migração 006 e GRANTs), credenciais da aplicação marketplace no SSM, `deploy` e `verify`.
- Repetir as variáveis do pagamento: `HOSPEDJA_PAYMENTS_ENABLED=true`, `HOSPEDJA_MP_LIVE_MODE=true` e o recebedor do grupo, que continua valendo para a hospedagem.
