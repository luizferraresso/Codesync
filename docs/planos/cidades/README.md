# Cidades em cards e correção da busca

Implementação local de 03/12/2026, na branch `feat/cidades-cards-busca`, worktree `Codesync-cidades`, criada da `main` revalidada em `4f64f991b1b7113756382809b5e5b68bf026d58f` (PR #30). Este documento registra a execução do plano `prompts-novos-chats/PLANO_CIDADES_CARDS_E_BUSCA.md`, disponível no workspace pai. A worktree documental `Codesync`, em `6a03d91`, permaneceu separada.

**Situação: implementado e validado localmente, preparado para revisão por PR a pedido do usuário. Sem merge, deploy ou APK novo.** As referências à produção no [estado atual](../../ESTADO_ATUAL.md) descrevem publicações anteriores. Não há migração, tabela, GRANT ou alteração financeira nesta entrega. O plano de logs de reserva pertence a outra tarefa.

## Comportamento entregue

- O início apresenta cidades em cards. Cada destino reúne hotéis distintos com oferta elegível; selecionar um card abre apenas a cidade/UF escolhida.
- A URL guarda cidade, UF, bairro, datas e hóspedes. Trocar cidade remove o bairro anterior e mantém datas/hóspedes. Detalhes, voltar/avançar e retorno do login para favoritar preservam os filtros. Ao reservar como visitante, o retorno após login/MFA também mantém quarto, datas e hóspedes, com parâmetros permitidos explícitos.
- Sem datas, o hotel mostra diária real e não inventa total do período. Com datas, a oferta considera noites, quantidade de quartos para o grupo e ocupação existente. A confirmação de disponibilidade continua no servidor ao reservar.
- Busca digitada resolve acentos, caixa, espaços e UF. Texto ambíguo exige seleção explícita em vez de escolher a primeira sugestão.
- Carga, erro com nova tentativa, vazio, atualização mantendo dados da mesma consulta, paginação e falha de foto têm apresentações distintas. Requisições obsoletas são canceladas e descartadas.
- Os cards usam foto acima do texto, com dimensões fixas e carregamento sob demanda. Nome, UF e ação ficam sobre fundo sólido. O layout usa três, duas ou uma coluna, com temas claro/escuro, foco e redução de movimento.
- A entrada por cidades deixa de carregar todos os hotéis/quartos. Favoritos, guias, detalhes e reserva mantêm seus contratos existentes.

## Defeito e evidência

O relato original de cidade sem resultado/preço não se reproduziu nos cinco GETs públicos por cidade/UF, sem datas: Ubatuba/SP, Brasília/DF, Recife/PE, Uberlândia/MG e São Paulo/SP retornaram hospedagem com diária. Foram leituras anônimas, sem alteração no catálogo.

Foi reproduzida outra inconsistência concreta: o autocomplete sugeria uma cidade cujo hotel publicado não tinha quarto contratável. Um teste HTTP novo falhou antes da correção e passou depois. Também foram cobertos cidade sem datas com preço e total nulo, homônimos, ausência de estoque/preço, publicação e restrição. Assim, a correção comprovada é a coerência entre sugestões, cards e ofertas; não se atribui uma causa não reproduzida ao relato original.

## API e implementação

`GET /api/v1/hoteis/cidades` retorna `data: {items, total, limit, offset, hasMore}`. Cada item contém somente `chave`, `cidade`, `uf` e `hoteis`. Padrão: 24 cidades; máximo: 100. Aceita `checkin`, `checkout` e `hospedes`; parâmetros desconhecidos ou inválidos retornam 422. Datas devem vir juntas, de amanhã até 365 dias para entrada e até 30 noites; hóspedes de 1 a 50. A rota vem antes de `/:id`.

`GET /api/v1/hoteis/destinos` conserva o formato e o máximo de oito sugestões e passa a aceitar UF, datas e hóspedes opcionais. Cidades e destinos compartilham o limite existente de 60 requisições/minuto por IP, com 429 `MUITAS_BUSCAS`. Consultas são públicas, com autenticação opcional nos moldes existentes.

O repositório de busca lê candidatos por chave crescente do quarto, em lotes de 1.000, sem o corte global de 5.000. A consulta SQL parametrizada exige hotel/quarto públicos, status compatível, ausência de restrição vigente e capacidade, diária e estoque positivos. Filtros de cidade/bairro são exatos e normalizados; UF distingue homônimos. O serviço compartilha essa seleção entre resultados, sugestões e cidades, calcula a melhor oferta e conta cada hotel uma vez. Empates e cursores preservam BIGINT sem conversão imprecisa para `Number`. A disponibilidade por datas consulta ocupação em lotes limitados.

O DTO de hotel permanece explícito: cidade, bairro e UF públicos; sem rua, número, CEP ou dados privados do titular. Os contatos continuam sujeitos às flags de publicação existentes. A listagem `/hoteis` sem filtros mantém seu comportamento para os clientes anteriores. Contratos: [OpenAPI](../../../src/docs/openapi.yaml).

A estratégia evita truncamento, mas ainda percorre os candidatos elegíveis antes de agrupar/ordenar. O teste com 6.001 quartos é unitário; não representa ensaio de carga em produção. Contagens e ofertas refletem o momento da consulta e podem mudar com reservas ou edição do catálogo.

## Fotografias

Foram incluídas fotos documentais das cinco cidades encontradas no catálogo público: Ubatuba, Brasília, Recife, Uberlândia e São Paulo. Rio de Janeiro era um exemplo do pedido, não uma cidade encontrada nessa consulta; nenhum destino ou hotel fictício foi criado.

As imagens têm 800 × 500 pixels em WebP e somam 279.018 bytes. O [manifesto versionado](../../../frontend/public/images/cities/manifest.json) informa arquivo, título, autor, origem, licença, data de captura, data de verificação, recorte e conversão. Os créditos ficam acessíveis em cada card. Há licenças CC BY 2.0 e CC BY-SA 3.0/4.0, preservadas nas derivações. Fotos de 2011 a 2017 são representativas, sem promessa de registro atual. Cidades futuras ainda sem imagem e arquivos com falha exibem alternativa identificada pelo nome da própria cidade.

## Validação local

Os resultados estão em [validacao.json](validacao.json); capturas em [evidencias](evidencias/). Os arquivos completos de execução permanecem em `Codesync/evidencias-locais/cidades-*.json`, fora da árvore versionada.

| Verificação executada | Resultado |
| --- | --- |
| `npm.cmd run check` | 110 arquivos, zero erros |
| `npm.cmd run integrity` | 110 módulos, 418 imports, 53 tabelas, zero problemas |
| `npm.cmd test` | 63 suítes, 934 testes aprovados |
| `npm.cmd run test:coverage` | 934 aprovados; 82,03% instruções, 75,11% ramificações, 77,58% funções, 83,80% linhas; limites existentes preservados |
| `npm.cmd test --prefix frontend` | 67 aprovados |
| `npm.cmd run build --prefix frontend` | TypeScript e build aprovados; avisos existentes de tamanho do pacote e importação Capacitor |
| `npm.cmd run test:db` | MySQL 8.4 isolado: 88 aprovados; um teste de migração legada não executado por exigir uma segunda instância dedicada |
| `npm.cmd run test:e2e --prefix frontend -- --reporter=list,json` | Regressão completa: 185 aprovados, claro e escuro, com Chrome instalado e API simulada |
| Playwright adicional `cities.spec.ts` | 18 aprovados nos dois temas; inclui quatro cenários adicionais à execução completa |
| Playwright final `app.spec.ts cities.spec.ts search.spec.ts` após o ajuste de retorno do login | 62 aprovados, incluindo dois novos cenários de visitante com MFA; 191 cenários distintos aprovados no conjunto das execuções |
| `npm.cmd run checksums:update` e `npm.cmd run checksums` | Manifesto atualizado e conferido ao finalizar |

O banco foi criado para esta tarefa, exposto somente em `127.0.0.1:3322`, com schema/status e migrações já existentes, e o contêiner temporário foi encerrado após os testes. Os testes usam dados fictícios. Mercado Pago, SES e DeepSeek não foram acionados de verdade; não houve mensagens, operações financeiras, escrita remota ou leitura de credenciais de produção. `docs:check` não existe nos scripts desta base e não foi apresentado como executado.

Os testes de navegador cobrem cidade → hospedagens → quarto/reserva, URL direta, histórico, categoria, login/favoritos, filtros, erro, nova tentativa, vazio, imagem quebrada e paginação. O axe e as capturas conferem 360/1280 px e os dois temas; as regressões existentes cobrem autenticação, MFA, perfil, guias, SAC, estornos e decisões humanas.

## Correção: fotos dos cards não apareciam (04/12/2026)

As fotos das cidades não eram exibidas na página inicial e os cards mostravam só o ícone de localização. O middleware do frontend (`src/middlewares/frontend.js`) servia apenas `/`, `/index.html` e `/assets`; `/images/cities/*.webp` caía no 404 JSON, o `onError` do card ativava a alternativa e os créditos continuavam visíveis, porque dependem só do manifesto. A API agora serve `/images/cities` (somente essa pasta, sem listagem, cache de 1 dia), com teste em `tests/http/frontend.test.js`. Não há migração. A correção só chega aos usuários com a publicação do backend; o frontend não muda.

## Revisão e publicação futura

Publicar esta entrega exige backend e frontend compatíveis: o novo início depende de `/hoteis/cidades`. Seguir o fluxo de revisão e publicação do projeto, em etapa separada. Não há migração nova a aplicar. O rollback deve restaurar as versões anteriores do backend e frontend em conjunto.

O [estado anterior](historico/ESTADO_ATUAL_PRE_CIDADES.md) e o [índice anterior](historico/INDICE_PRE_CIDADES.md) foram copiados antes das notas desta entrega. São cópias históricas; seus links relativos se referem às posições originais em `docs/`.
