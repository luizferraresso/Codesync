# Homologação local isolada para as áreas profissionais

Este ambiente prepara a infraestrutura de P0 e executa **a versão atual** do sistema. As funcionalidades novas continuam planejadas; P0 não registra suas rotas na API.

## Isolamento

- Projeto Docker: `hospedja-professional-hml`, rede própria interna e volume exclusivo `professional_hml_mysql` dentro do projeto.
- Site/API: **http://127.0.0.1:3106/**, por gateway Nginx com upstream fixo. API e MySQL não publicam portas; somente o gateway usa a interface de loopback.
- Host do banco é fixo `db`, dentro do Compose; não é configurável por `.env` de produção. O nome SQL `hospedja` é mantido por compatibilidade do schema, em um servidor/volume separados.
- Credenciais aleatórias exclusivas em `.env.p0-hml`, ignorado por Git, Docker build e manifesto de checksums. Não mostrar esse arquivo no chat.
- Inicialização com schema atual e códigos de status; sem seed de usuários, hotéis, quartos, guias ou registros históricos de apresentação. Auditoria nasce DOMAIN_ONLY e legado somente leitura.
- Imagem local `hospedja:professional-hml-p0`; não publica imagem na AWS ou no Docker Hub.
- API/MySQL estão somente na rede interna, sem saída para SES/S3. O gateway participa também da rede frontal para permitir o acesso pelo navegador local, sem ser proxy aberto. A integração real será configurada/testada nas etapas correspondentes; não flexibilizar a rede apontando para RDS de produção.

## Preparar e abrir

Na raiz do repositório, com Docker Desktop usando containers Linux:

```powershell
node scripts/setup-p0-hml.cjs
docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml config --quiet
docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml up -d --build --wait
```

Abra **http://127.0.0.1:3106/** e **http://127.0.0.1:3106/api-docs/**. O frontend empacotado usa `/api/v1` no próprio host local. Contas AWS não existem nesse banco novo, e o APK atual continua apontando para AWS; não usá-lo como prova de acesso ao banco de homologação.

Opcionalmente, para criar a própria conta ADMIN **neste banco local**, o titular informa os dados diretamente no terminal:

```powershell
docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml exec api node src/cli/bootstrap-admin.js
```

Não é necessário criar essa conta para o aceite de infraestrutura P0. Antes de testes com dados pessoais, usar identidades próprias/autorizadas e definir a retenção do ambiente. Nunca copiar um dump de produção para cá para facilitar testes.

## Reproduzir as verificações de contrato

```powershell
node scripts/p0-contracts.cjs
npm.cmd run typecheck --prefix frontend
npm.cmd run checksums
```

`node scripts/p0-contracts.cjs --write` regenera os tipos TypeScript depois de uma mudança deliberada no contrato. Não atualiza automaticamente a especificação ou as rotas de produção.

Para a validação formal OpenAPI e os casos positivos/negativos de schemas, foi usado `openapi-spec-validator==0.7.2`, instalado isoladamente fora do repositório. Reproduzir sem alterar o Python global:

```powershell
python -m pip install --target '..\validacao-p0\python' 'openapi-spec-validator==0.7.2'
python docs/planos/p0/validar-contratos.py --tools-path '..\validacao-p0\python'
```

Os casos verificam o contrato, incluindo recusa de campos administrativos em autosserviço. Não comprovam autorização de endpoints novos, que ainda não existem.

Com o Compose iniciado, reproduzir os smoke tests HTTP e as consultas locais de conferência:

```powershell
python docs/planos/p0/validar-homologacao.py
```

O script usa apenas o projeto `hospedja-professional-hml`, verifica as contagens e gera `validacao-local.json`. Os testes de falhas HTTP podem produzir eventos legítimos de auditoria neste banco local, sem criar contas ou cadastros de negócio.

## Parar sem perder dados

```powershell
docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml stop
```

O volume permanece. Não executar `down -v`, exclusão de volumes ou limpeza geral do Docker para esta validação.

## Limites do aceite

Health 200 e catálogo vazio comprovam conectividade da versão atual ao banco isolado. Rotas futuras ausentes retornam 404; `/api/v1/guias/me` ainda pode retornar 422 porque o roteador atual interpreta `me` como o parâmetro `:id`. Isso é esperado até implementar a rota específica antes da genérica. Testes funcionais de aprovação, fotos e recuperação serão executados em P1–P7.

Este ambiente é HTTP/loopback e não está acessível no celular por USB como o ambiente AWS. HTTPS público, e-mail real, armazenamento S3 e eventual homologação compartilhada exigem configuração separada; nenhum desses recursos é provisionado aqui.
