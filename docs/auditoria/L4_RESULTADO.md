# L4 — consulta unificada e API administrativa

Concluída localmente e publicada em 01/12/2026 com o pacote final. A etapa não exige migração ou GRANT novo. Ver [resultado final e validação no RDS](L6_RESULTADO.md).

## Contrato e aceite

- `GET /api/v1/admin/logs`: filtros `domain`, `entityId`, `event`, `result`, `userId` (autor), `hotelId`, `requestId`, `from`, `to`, `limit` e `cursor`.
- `GET /api/v1/admin/logs/:domain/:eventId`: detalhe com diff permitido, metadados sanitizados, condição atual da entidade e correlação autorizada limitada a 30 eventos.
- Apenas ADMIN ou GESTOR_HOSPEDAGEM. Gestores consultam HOTEL/QUARTO/GESTOR com EXISTS por vínculo ativo no servidor, tanto na lista quanto no detalhe e correlação. Desativar vínculo revoga acesso imediatamente. Outros perfis são bloqueados.
- Zod estrito recusa campos desconhecidos, identificadores inválidos, datas impossíveis, SQL em filtros e combinação domínio/evento incompatível. Período padrão sete dias, máximo de 31. Datas UTC são mantidas com microssegundos.
- Cursor HMAC com finalidade específica, ligado ao usuário e aos filtros. Ordenação descendente por `(ocorrido_em, dominio, event_id)`. Próximas páginas preservam o intervalo inicial. Não há offset nem dependência do ID numérico da tabela.
- UNION ALL usa somente os 13 destinos fixos; o arquivo genérico não é exposto pela API. Sem filtro seletivo, usa partições do índice resultado/data, incluindo NULL histórico, com limite por partição. Outros filtros usam os índices já existentes. Não foi necessário ALTER no RDS.
- Limite MySQL de dois segundos por statement e três segundos no cliente; timeout vira 504 controlado. Cache HTTP desabilitado.
- Diffs e metadados são sanitizados novamente na leitura. Motivo livre, IP, mensagens, CPF/hash/JWT/token e valores antigos genéricos não são expostos. Dado contaminado é omitido. Campos desconhecidos permanecem nulos.
- Identidade composta funciona mesmo com o mesmo UUID em tabelas de domínios diferentes. Links são internos para hotel/quarto/guia somente quando o alvo atual está disponível; excluídos/inativos mantêm o registro histórico e não recebem link inválido. Outros domínios continuam com ID, sem inventar telas de produto.

## Validação

- 380 testes unitários/HTTP aprovados; cobertura global 84% statements, 78,87% branches, 72,14% funções e 86,60% linhas, sem reduzir mínimos.
- 12 cenários MySQL aprovados com conta SQL que não possui escrita na `tb_log`: permissões, cursor, igualdade de timestamps/UUID entre domínios, filtros, isolamento de dois gestores, revogação de vínculo, sanitização, exclusão/inativação de entidade e timeout real no servidor.
- Checagens sintática e estrutural aprovadas. Swagger atualizado com as duas rotas e seus parâmetros.
- Evidência: `evidencias/L4-integracao.json`; relatório de cobertura local em `evidencias/L4-cobertura.log`.

```powershell
npm.cmd run test:coverage
node docs/auditoria/test-l4.cjs
```

O runner exige o MySQL fictício local na porta 3309 e cria schema/conta próprios. Não acessa produção. Para repetir, aguarde o contêiner ficar saudável após `docker start codesync-revisao-demo-db-1`.

O limite de execução e o uso de LIMIT por partição seguem os recursos documentados de [MAX_EXECUTION_TIME](https://dev.mysql.com/doc/refman/8.4/en/optimizer-hints.html) e [UNION com cláusulas por bloco](https://dev.mysql.com/doc/refman/8.4/en/set-operations.html).
