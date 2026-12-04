---
name: deploy-aws
description: Publica a main do HospedJá na AWS (EC2 + RDS) pelo script oficial P7, com snapshot, migração, deploy e verificação. Use somente quando o usuário pedir explicitamente o deploy.
disable-model-invocation: true
argument-hint: "[commit ou main]"
---

# Deploy do HospedJá na AWS

Publica um commit **já mesclado na `main`** pelo script oficial `docs/planos/p7/deploy-aws-p7.py`.
Alterar a AWS exige autorização explícita do usuário: se ele não pediu o deploy nesta conversa, pergunte antes.

## Antes de começar (pare se algo falhar)

1. **Commit alvo.** `git fetch origin`, e use `origin/main` (ou o commit pedido em `$ARGUMENTS`). Só publique commit que esteja na `main`.
2. **CI verde.** `gh run list --branch main --limit 6`: API Tests, Frontend e Android do **mesmo commit** precisam estar `success`. Se algum estiver rodando, espere. Se falhou, mostre o erro e pare.
3. **Checkout limpo e novo.** Crie um worktree separado do commit (`git worktree add --detach ../Codesync-deploy-<sha7> <sha>`). O script de upload recusa árvore com alterações; nunca publique de uma pasta de trabalho suja.
4. **Sessão da AWS válida.** `sts get-caller-identity` (pela CLI da máquina; neste projeto, o wrapper `operacao-aws-2026-10-29/aws.py`). Se responder "session has expired", peça ao usuário para rodar `aws login --profile hospedja-deploy` e espere. Não tente logar por ele.
5. **Variáveis fixas do pagamento e da IA.** Todo deploy precisa repeti-las, senão o pagamento é desligado:
   - `HOSPEDJA_PAYMENTS_ENABLED=true`
   - `HOSPEDJA_MP_LIVE_MODE=true`
   - `HOSPEDJA_MP_COLLECTOR_ID=<User ID da conta vendedora de teste>` (não é segredo; vem da memória do projeto ou do usuário, nunca invente)
   - `HOSPEDJA_SAC_AI_ENABLED=true` (a chave `/hospedja/prod/DEEPSEEK_API_KEY` já está no SSM)

## Execução

Use o executor desta skill, que lê da AWS os valores que variam (conta, ARN do segredo do RDS, remetente do SES) e mascara conta e e-mail na saída:

```
python .claude/skills/deploy-aws/p7-runner.py --repo <worktree> --cli <caminho do aws.py> --collector <id> --phases upload,snapshot,migrate,deploy,verify --log <arquivo.log>
```

- Rode em **segundo plano** e acompanhe o `--log` com um monitor: o envio do pacote leva de 10 a 25 minutos e a saída só aparece no fim de cada fase.
- Avise o usuário a cada fase concluída. Fases: `upload` (envio e imagem) → `snapshot` (banco) → `migrate` → `deploy` (troca do container; a API fica fora do ar por uns 3 minutos) → `verify`.
- O executor para na **primeira falha**. Não pule fase, não rode `snapshot` duas vezes: se uma fase foi interrompida, confira na AWS se o snapshot já existe antes de repetir.
- Se `migrate` terminar com `MFA_CONFIG_PENDENTE` num ambiente antigo, é esperado; o preflight completo roda no `deploy`.
- Migração nova: o preflight exige GRANT por tabela nova para `hospedja_app`. Se faltar, pare e explique.

## Depois do deploy

1. Confirme: `GET /health` = 200, `/api/v1/pagamentos/configuracao` com `habilitado=true`, uma rota nova do commit (ex.: `/api/v1/hoteis/cidades` = 200) e rotas protegidas respondendo 401.
2. Confira no log: `DEEPSEEK_MOCK=false` e "Container anterior preservado e parado" (esse é o ponto de rollback).
3. As evidências ficam em `docs/planos/p7/evidencias/`. Registre o deploy em `docs/ESTADO_ATUAL.md` por um PR de documentação (use a skill `pr-main`); não faça push direto na `main`.
4. Se o usuário pedir, gere e instale o APK (`npm run android:apk` em `frontend/`, JDK 21 portátil em `ferramentas-mobile/`), arquivando o anterior em `entrega-mobile/`.

## Regras que nunca se quebram

- **Nunca** imprima ou grave senhas, tokens, chaves (DeepSeek, Mercado Pago, MFA), `.env`, número da conta AWS ou e-mails.
- **Nunca** rode `scripts/test-deepseek.js` nem faça testes que gastem tokens da IA.
- Deploy só de checkout limpo; sem alterar o script nem as evidências à mão.
- Não crie contas nem dados fictícios em produção; testes em produção são só de leitura.
- Se a produção ficar fora do ar por mais de 5 minutos, ou a verificação falhar, **pare** e informe. Rollback é decisão do usuário (o container anterior está parado na EC2).
