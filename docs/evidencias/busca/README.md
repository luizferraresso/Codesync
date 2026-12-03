# Busca de hospedagens — validação local em 03/12/2026

Branch `feat/busca-inteligente`, baseada na `main` `8d53bda`. Implementação completa do servidor e da interface: destino com sugestões, datas, hóspedes, disponibilidade, oferta com total, histórico na conta e repasse à reserva.

## Verificações

| Verificação | Resultado |
| --- | --- |
| `npm run check` | 101 arquivos, nenhum erro |
| `npm run integrity` | 101 módulos, 351 imports, 48 tabelas, nenhum problema |
| `npm test` | 873 testes, 57 suítes; todos passando |
| `npm run test:coverage` (suíte final) | 873 testes, 57 suítes; todos passando |
| Cobertura | 87,31% statements; 80,84% branches; 80,30% functions; 89,06% lines |
| `npm run test:db` | 43 testes, 8 suítes; todos passando, MySQL 8.0 real na porta 3317 |
| `npm test --prefix frontend` | 63 testes passando |
| `npm run build --prefix frontend` | TypeScript e Vite concluídos |
| Playwright completo | 157 testes passando nos projetos claro/escuro, incluindo 8 testes de busca |
| `npm run test:deploy` | 11 cenários passando, executados pelo responsável no PowerShell por restrição de acesso ao Docker nesta sessão; nenhuma chamada AWS |
| BOM / CRLF | BOM preservado em schemas.js e openapi.yaml; CRLF preservado nos arquivos TypeScript |

Todos os testes de API/banco usam `DEEPSEEK_MOCK=true` e chave DeepSeek vazia. Mercado Pago e serviços externos simulados; nenhuma operação em produção. O container descartável `busca-mysql-3317` foi removido pelo responsável depois dos testes. O container da porta 3307 não foi alterado.

Os testes antigos de checkout passaram a usar períodos distintos por cenário, mantendo o estoque original de três quartos: reservas criadas em um teste não devem ocupar as vagas do teste seguinte. A disputa real pela última vaga continua coberta no teste MySQL da busca (uma criação aceita e outra recusada com 409).

O spec antigo de layout usa o filtro de categoria, pois a tela inicial substituiu o campo textual pela busca por destino. O fluxo novo é coberto em `search.spec.ts`. Os fixtures de CEP e cadastro bloqueiam fontes externas, evitando esperas de rede sem relação com os fluxos simulados.

O build informa um bundle principal de aproximadamente 504 kB (149 kB gzip), além do aviso existente de importação do Capacitor estática/dinâmica. Não há erro de compilação.

## Capturas

Dados fictícios de `frontend/tests/e2e/search.spec.ts`. Cada tema (claro/escuro) tem capturas em 360 px e 1280 px dos quatro estados: barra inicial, sugestões abertas, histórico e resultado. No celular, sugestões e histórico aparecem no diálogo em tela cheia.

| Estado | Claro 360 px | Claro 1280 px | Escuro 360 px | Escuro 1280 px |
| --- | --- | --- | --- | --- |
| Barra | [Abrir](claro-360-barra.png) | [Abrir](claro-1280-barra.png) | [Abrir](escuro-360-barra.png) | [Abrir](escuro-1280-barra.png) |
| Autocomplete | [Abrir](claro-360-autocomplete.png) | [Abrir](claro-1280-autocomplete.png) | [Abrir](escuro-360-autocomplete.png) | [Abrir](escuro-1280-autocomplete.png) |
| Histórico | [Abrir](claro-360-historico.png) | [Abrir](claro-1280-historico.png) | [Abrir](escuro-360-historico.png) | [Abrir](escuro-1280-historico.png) |
| Resultado | [Abrir](claro-360-resultado.png) | [Abrir](claro-1280-resultado.png) | [Abrir](escuro-360-resultado.png) | [Abrir](escuro-1280-resultado.png) |

O axe verifica WCAG A/AA, incluindo contraste, nas 16 combinações. Somente o logotipo é excluído, como nos specs existentes (exceção de contraste de marca); nenhum campo, botão, lista ou resultado novo é excluído. Os testes também verificam ausência de rolagem horizontal, teclado (setas, Enter, Esc), visitante sem histórico, navegação por histórico, limpeza, categoria, preço total, quantidade de quartos, valores da reserva, conflito 409 e recuperação de falhas.

## Requisitos de publicação e limites

Sem migração de schema. O deploy futuro precisa de snapshot e fase `migrate` para conceder escrita em `tb_pesquisa`; deploy e preflight foram atualizados. Persistência do histórico limitada à própria conta, cinco buscas distintas, sem texto livre, com transações auditadas sem destino/datas nos logs.

Ocupam vagas: CONFIRMADA/CONCLUIDA; PENDENTE de menos de 60 minutos; ou PENDENTE com pagamento PENDENTE de menos de 35 minutos. Criação/checkout conferem a vaga sob bloqueio. Aprovação tardia de Pix/boleto/link antigo ainda pode causar overbooking; não há estorno automático nem calendário por quarto individual. Busca por destino substitui busca por nome na tela inicial, e só buscas com destino/datas completos entram no histórico. Leitura limitada a 5.000 hotéis e 5.000 tipos publicados por consulta. Detalhes em `docs/ESTADO_ATUAL.md`.

Arquivos em comum com outras frentes: CatalogScreens.tsx, ReservationScreens.tsx, api/index.ts, api/types.ts, index.css, OpenAPI, docs, deploy-aws-p7.py, preflight-deploy.js e SHA256SUMS.txt. Com o PR #21, somente docs/OpenAPI. Não foi realizado push, abertura de PR, merge de PR ou deploy.
