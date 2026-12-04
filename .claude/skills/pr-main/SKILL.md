---
name: pr-main
description: Cria branch, valida, faz push e abre um Pull Request para a main do HospedJá, acompanha o CI e, só se o usuário pedir, faz o merge. Use quando o usuário pedir para abrir PR, enviar alterações ou fazer merge.
argument-hint: "[resumo curto da mudança]"
---

# Pull Request para a main

Nunca faça push direto na `main`. Todo código vai por branch + PR. O **merge só acontece se o usuário pedir** e com o CI todo verde.

## 1. Preparar

1. `git status` e `git fetch origin`. Se há alterações que não são desta tarefa, pergunte antes de incluí-las.
2. Branch com nome claro, a partir da `origin/main` atual: `feat/...`, `fix/...`, `docs/...` ou `chore/...`. Se já estiver numa branch de trabalho, mantenha.
3. Se a pasta for compartilhada com outras tarefas, trabalhe num worktree próprio (`git worktree add -b <branch> ../Codesync-<nome> origin/main`). Alguns worktrees pertencem a outro usuário do Windows: use `git -c safe.directory=*`.
4. Dependências: `npm ci` na raiz e em `frontend/` se faltarem (`npm.cmd` no PowerShell com scripts bloqueados).

## 2. Validar localmente (o CI repete tudo isto)

Na raiz:

```
npm run checksums:update      # SEMPRE: o CI confere o manifesto SHA256SUMS.txt
npm run check                 # sintaxe
npm run integrity             # módulos, imports e tabelas
npm test                      # Jest (mantém cobertura mínima; nunca baixe os limites)
```

Em `frontend/`, quando houver mudança de tela ou de API:

```
npx tsc --noEmit && npm test && npm run build
npm run test:e2e              # Playwright (instale o navegador com: npx playwright install chromium)
```

- Mudou `deploy-ec2.sh` ou `deploy-aws-p7.py`: rode também `npm run test:deploy` (Docker).
- Mudou algo do banco: migração **aditiva**, nova tabela com GRANT para `hospedja_app`, schema em `database/01_schema.sql` e o preflight do deploy atualizado.
- Mudou a API: atualize `src/docs/openapi.yaml` e `docs/ROTAS_E_PERMISSOES.md`.
- Documentação pura: só `checksums:update` e `check`. Lembre que `src/docs/openapi.yaml` é a página `/api-docs` publicada, não é só texto.

Se algo falhar, mostre a saída e corrija antes de seguir. Não use `--no-verify`.

## 3. Segurança antes do commit

- Revise `git diff --cached`: nada de `.env`, senhas, tokens, chaves, CPF, e-mails de pessoas ou dados de produção. Arquivos de evidência (`docs/planos/p7/evidencias/`) são conferidos por padrões antes de entrar.
- Não inclua artefatos de build (`dist/`, `node_modules/`, APKs) nem alterações geradas por `cap sync` em `frontend/android/` (restaure com `git checkout --`).

## 4. Commit, push e PR

- Commit com mensagem curta no padrão `feat:`, `fix:`, `docs:`, `chore:` ou `ci:`, e um corpo explicando o **porquê**. Termine com a linha de coautoria que o ambiente indicar.
- `git push -u origin <branch>`.
- `gh pr create --base main` (no Git Bash, a CLI fica em `/c/Program Files/GitHub CLI`). Corpo do PR em português com: **Resumo**, **O que mudou**, **Testes rodados** (com números reais), **Precisa de deploy?** (sim/não e por quê, citando migração) e **Limites conhecidos**. Termine com a linha de geração do ambiente.

## 5. Acompanhar o CI

1. `gh pr checks <n> --watch` em segundo plano. Jobs: `unit-and-http`, `mysql-integration`, `web` e `android` (o do Android leva alguns minutos).
2. Se algo falhar: `gh run view <id> --log-failed`, ache a causa e corrija na mesma branch. Conhecido: o teste do WebView no emulador do Android já foi instável por foco da janela; confirme se é isso antes de rerodar.
3. Se a `main` avançou e o PR ficou com conflito: `git merge origin/main`, resolva mantendo as duas mudanças, rode `npm run checksums:update` (o manifesto sempre conflita), rode a validação de novo e envie.

## 6. Merge

- **Só quando o usuário mandar** e todos os checks estiverem verdes. Antes, confirme que o PR está `MERGEABLE`.
- Depois do merge, confira o CI da `main`. Deploy é outra etapa: use a skill `deploy-aws`, somente se o usuário pedir.
- Se o usuário disse que cuida do CI e do merge, pare depois de abrir o PR e entregue o link.
