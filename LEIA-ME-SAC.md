# HospedJá — integração do SAC à main atualizada

Base: `MAIN - CODESYNC.zip`. Origem do SAC: `HospedJa_Branch_Igor_Victor_Unificado(2).zip`.

A integração preserva a main fornecida como base, incluindo os contratos e implementações de autenticação, catálogo, favoritos, reservas, Mercado Pago, áreas profissionais, auditoria, recuperação de senha, Android, migrations e arquivos de dependências. Não houve merge remoto nem push; este ZIP contém os fontes unificados, sem `.git`, dependências instaladas, `.env` privado ou builds gerados. O manifesto SHA256SUMS.txt foi regenerado para os arquivos entregues.

## 1. Arquivos originais alterados

| Arquivo | Alteração pontual |
|---|---|
| `src/app.js` | Montagem da rota `/api/v1/chatbot` antes do fallback da SPA. |
| `src/config/env.js` | Configuração e validação dos cinco parâmetros DeepSeek, sem modificar os parâmetros existentes. |
| `frontend/src/App.tsx` | Importação e montagem do componente Chatbot dentro dos providers e HashRouter. |
| `frontend/src/api/index.ts` | Tipos e métodos `sacSend` e `sacHistory` e cliente do contrato SAC, sem substituir os métodos existentes. |
| `.env.example` | Variáveis de exemplo do SAC; nenhuma credencial real. |
| `compose.yaml` | Repasse opcional das variáveis DeepSeek ao container da API. |
| `SHA256SUMS.txt` | Manifesto regenerado pelo script original da main. |

## 2. Arquivos incorporados ou novos

- `frontend/src/components/Chatbot.tsx`: janela, sugestões, envio por Enter, indicador, histórico por sessão e formatação em negrito. Posicionamento ajustado ao breakpoint da navegação da main.
- `src/routes/chatbot.routes.js`: rotas protegidas por JWT, validações, rate limit de 20 mensagens/minuto por IP e erros no middleware padrão da main. Respostas de sucesso preservam o contrato SAC original sem envelope.
- `src/services/chatbot-database.service.js`: consulta parametrizada de hotéis ativos e quartos disponíveis, usando o filtro `published` da main para evitar divulgar registros não publicados.
- `src/services/deepseek.service.js`: integração com IA, histórico recente, catálogo, fallback FAQ, limite de tokens e logs de consumo. Modelo padrão `deepseek-flash`.
- `src/services/sac-faq.service.js`: respostas de contingência e regras atualizadas de pagamento conforme `PAYMENTS_ENABLED`. O checkout é o já existente na main, em ambiente de teste, e o SAC apenas orienta.
- `src/services/sac-atendimento.service.js`: persistência em `tb_atendimento` e `tb_mensagem`, verificação de propriedade da conversa e integração com a transação e auditoria setorial existentes. A auditoria recebe apenas IDs/status, não o texto das mensagens.
- `scripts/test-deepseek.js`: diagnóstico opcional da conexão real, limitado ao domínio oficial.
- `tests/unit/sac-inteligente.test.js`: testes do FAQ, contexto, integração simulada e configurações de pagamento.
- `tests/unit/sac-integracao-main.test.js`: testes do filtro de publicação, propriedade do histórico e registro transacional/auditoria com mocks.
- Este `LEIA-ME-SAC.md`.

## 3. Executar localmente (Windows/PowerShell)

Pré-requisitos da main: Node.js 22.18 ou superior compatível (recomenda-se Node 22 LTS atualizado), npm e Docker Desktop. Extraia o ZIP para uma pasta nova, abra o terminal na raiz que contém `package.json`, `src` e `frontend`. Preserve os projetos anteriores.

Para uma instalação isolada, com banco local fictício:

```powershell
npm ci
npm ci --prefix frontend
node scripts/setup-local-env.js
docker compose -p hospedja-sac-local up -d --wait db
npm run db:migrate
```

O script original `setup-local-env.js` cria `.env` com segredos aleatórios e `DB_PORT=3307`, compatível com o mapeamento da porta MySQL do Compose original. O nome de projeto Compose isola o volume novo; a porta 3307 precisa estar livre. Não execute seeds/migrations contra produção. Se optar por reaproveitar um banco antigo, faça backup e confira credenciais, porta e migrations 004/005 antes de iniciar. Não apague os volumes existentes. A migration 005 é necessária para as regras de publicação da main; a 004 para a auditoria.

No `.env` **local**, acrescente ou ajuste estas cinco linhas (não substitua as configurações da main):

```dotenv
DEEPSEEK_MOCK=false
DEEPSEEK_API_KEY=COLOQUE_SUA_CHAVE_REAL_APENAS_NO_ENV_LOCAL
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_TIMEOUT_MS=30000
```

Para testar sem consumo, use `DEEPSEEK_MOCK=true` e deixe a chave vazia. Não envie o `.env` ao GitHub. Evite copiar integralmente o `.env` antigo, porque ele pode apontar para banco/porta de outra versão. Caso queira testar a conexão real e já tenha configurado a chave, execute `node scripts/test-deepseek.js` (uma chamada tarifada). O checkout existente só é habilitado conforme a configuração original de pagamentos da main; este procedimento não habilita pagamentos.

Terminal 1, na raiz:

```powershell
npm run dev
```

Terminal 2, também na raiz:

```powershell
npm run web:dev
```

Abra `http://127.0.0.1:5173/`, entre com uma conta de teste válida e abra o botão flutuante do SAC nas páginas `/app`. Não envie dados pessoais, documentos, senhas ou cartões pelo chat. O texto da mensagem, histórico recente e catálogo são enviados ao provedor de IA quando o modo real está ligado.

## 4. Contratos HTTP do SAC

Base `/api/v1/chatbot`; JWT obrigatório (`Authorization: Bearer ...`).

- `POST /mensagem`: JSON `{ "mensagem": "Quais são as melhores hospedagens?" }`. Para continuar, acrescente `"id_atendimento": 17` (o ID retornado na chamada anterior). Limite de 2.000 caracteres. Sucesso HTTP 200: `{ "id_atendimento": 17, "resposta": "...", "assunto": "HOSPEDAGENS", "modo": "deepseek" }` (ou `faq`).
- `GET /atendimentos/:id/historico`: sucesso HTTP 200, objeto `{ atendimento, mensagens }`, somente para o dono do atendimento.
- `GET /hoteis?cidade=Uberlândia`: `{ total, hoteis }`, somente catálogo publicado; preços mínimos de referência, sem garantia de disponibilidade para datas específicas.
- Erros usam o contrato central da main `{ error: { code, message } }`. Sem sessão: 401. Dados inválidos: 400. Atendimento inexistente/alheio: 404. Limite: 429. Falhas de infraestrutura podem produzir 500 ou 503 conforme o middleware central.

O SAC não altera reservas, realiza cobranças, processa estornos ou modifica o cadastro do cliente. Apenas os atendimentos, mensagens e respectivas informações de auditoria são persistidos.

## 5. Validação desta entrega

- `npm run check`: 92 arquivos JavaScript, sem erro sintático.
- `npm run integrity`: 92 módulos, 310 imports relativos, 48 tabelas, zero problemas; parser YAML recuperado das dependências do ZIP do SAC somente para essa verificação.
- Duas suítes específicas do SAC: 13 testes aprovados via Jest recuperado das dependências do ZIP do SAC, incluindo mocks da IA, banco e auditoria. Não representam testes reais de MySQL ou DeepSeek.
- Frontend: 38 testes unitários aprovados com `node --experimental-strip-types --test frontend/tests/*.test.mjs` (Node 22.16 disponível no ambiente de análise); verificação sintática dos três arquivos TS/TSX envolvidos sem erros. Não equivale a typecheck/build completo.
- Instalação `npm ci --offline` da main bloqueada por pacotes que não estavam no cache (backend: zod 4.6.7; frontend: yauzl 2.10.0). Não alteramos dependências ou lockfiles para contornar o bloqueio. O conjunto completo de testes Jest, build Vite, testes HTTP/E2E com infraestrutura real e build Android ainda precisam ser executados no ambiente do projeto.
- Não houve chamada real à DeepSeek nem uso de chave privada nesta integração.

Validação final a realizar após instalar as dependências na máquina de desenvolvimento:

```powershell
npm run check
npm run integrity
npm test
npm run web:test
npm run web:build
```

Teste manualmente: login, abertura do SAC, sugestões, contexto, preços, recarga da página, nova conversa, pagamento ligado/desligado, e acesso a uma conversa por outro usuário de teste. Confira os fluxos originais da main e os logs de auditoria. A integração não deve ser publicada na main sem revisão e validação.

## 6. Git

O ZIP é somente uma árvore de fontes para comparação/teste. Não use `git init` para substituir a história do projeto. Para publicar, trabalhe em clone atualizado e branch própria; aplique apenas os arquivos listados nas seções 1 e 2, revise os diffs e execute os testes. Se a branch tiver mudanças da main posteriores a esta entrega, preserve-as ao aplicar os pontos de integração. Nunca envie `.env` ou use push forçado.
