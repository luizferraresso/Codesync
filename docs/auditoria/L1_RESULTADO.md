# L1 — migração aditiva de auditoria

Data: 01/12/2026. **Migração aplicada e validada no RDS após ação manual do responsável.**

Snapshot: `hospedja-pre-audit-l1-20261201035443`. RDS conferido com 48 tabelas, zero triggers e zero FKs inseguras de auditoria. Os 288 registros antigos da tabela genérica foram preservados, com comparação SHA-256 dos campos originais antes/depois. API saudável; permissão temporária removida. Evidências em `evidencias/L1-rds.json` e `L1-operacao.json`.

Duas tentativas de transporte pararam antes do DDL (opção de shell e leitura dos fontes pelo usuário node). Foram corrigidas sem ampliar o prazo da autorização original, com evidências preservadas. O aplicador agora verifica a leitura dos fontes antes de acessar a credencial.

## Entrega concreta

- `database/migrations/004_domain_audit.js`: migração reiniciável por coluna, índice e FK, chamada pelo runner existente sob o lock de migrações.
- `database/01_schema.sql`: schema de instalação nova atualizado e compatível com o seed fictício. O schema de L0 foi preservado em `schema-L0.sql`.
- Cinco novas tabelas canônicas: `tb_log_guia`, `tb_log_usuario`, `tb_log_seguranca`, `tb_log_ocorrencia` e `tb_log_atendimento`.
- Colunas comuns nas 13 tabelas setoriais e em `tb_log`: UUID, correlações, evento, resultado, motivo, origem, autor/perfil/sujeito, snapshots de IDs, UTC, referência de legado, metadados e diff.
- Nove índices por tabela: UUID único; origem/ID legado únicos; entidade/data/UUID; autor/data; evento/data; resultado/data; request; operação e escopo de hotel.
- FKs de auditoria com `SET NULL`, mantendo os identificadores originais. Nenhum CASCADE de auditoria nem DROP de `tb_log`.
- Três estruturas técnicas para L3: `tb_audit_control`, `tb_audit_backfill_checkpoint` e `tb_audit_backfill_result`. O schema passa de 40 para 48 tabelas. Elas não ativam automaticamente escrita dupla, backfill ou cutover.
- Preflight novo bloqueia releases sem as colunas da migração 004 e seu controle de versão. A conta permanente da aplicação não recebe ALTER.

## Compatibilidade e fidelidade histórica

`event_id` possui default UUID para manter a aplicação antiga capaz de inserir na tabela genérica antes da L2. O escritor novo deverá sempre fornecer seu UUID explícito, para deduplicação e escrita dupla.

Todos os campos antigos e valores conhecidos são preservados. Campos comuns ausentes recebem NULL quando o fato histórico não é conhecido; não se inventa resultado de sucesso para um log setorial que só registrava CRUD. `LEGADO_PENDENTE` marca esses registros; diff/metadados novos permanecem nulos, sem copiar textos antigos para a nova trilha sanitizada.

`tb_log.origem`, já existente como texto, é preservada para não descartar valores históricos desconhecidos; as tabelas setoriais usam o enum das origens autorizadas. A validação estrita dos eventos novos, inclusive resultado obrigatório e proibição de dados sensíveis, pertence ao contrato da L2. A aplicação continua usando o escritor antigo até essa etapa.

O timestamp histórico é preservado em `ocorrido_em`; `registrado_em` indica a preparação da representação nova em UTC. Request/operation que não existiam permanecem nulos. Os campos de ID original não são FKs e sobrevivem à exclusão da entidade/autor/sujeito; as referências vivas ficam nulas.

MySQL executa DDL com auto-commit. A migração não promete rollback conjunto de todos os ALTERs: ela é retomável e será precedida por snapshot. Uma FK desconhecida/divergente interrompe a migração para revisão, sem formar nomes a partir de HTTP.

## Testes executados

**9/9 cenários em MySQL 8.0 e os mesmos 9/9 em MySQL 8.4**, em schemas novos isolados, sem modificar o RDS nem o banco de demonstração `hospedja`:

1. Upgrade do schema L0 com seed e registro setorial pré-existente.
2. Preservação de campos/timestamp legados, sem inventar diff ou resultado.
3. Presença das colunas comuns e dos índices nas 14 tabelas de auditoria.
4. Exclusão real de entidade e autor, mantendo evento e IDs originais.
5. Rejeição de UUID e referência legada duplicados pelo banco.
6. Todas as FKs de auditoria conferidas com SET NULL.
7. Inserção da aplicação antiga sem informar novas colunas.
8. Reexecução e retomada após remoção de uma FK, simulando interrupção de DDL.
9. Instalação nova com seed e runner repetido.

Suíte completa atual: **239/239 testes**, 22 suítes, com os testes da L0 e a nova regressão do preflight. Sintaxe e integridade estrutural passaram: 45 módulos, 120 imports e 48 tabelas no schema novo. Nenhum produtor de negócio foi refatorado antes desse aceite de schema.

Evidências: `evidencias/L1-schema.json`, `L1-schema-mysql84.json`, `L1-backend-jest.json` e logs locais. Os schemas de teste foram preservados; o contêiner MySQL 8.4 auxiliar pode ser iniciado novamente com `docker start codesync-audit-l1-mysql84`.

## Ação manual obrigatória antes de aplicar no RDS

Copiar a linha inteira no PowerShell:

```powershell
python 'C:\Arquivos de Aula\Codesync\Codesync\scripts\authorize-domain-audit-migration.py'
```

Esse comando:

1. Confere a conta AWS e cria um snapshot novo de `hospedja-db`.
2. Aguarda o snapshot ficar `available`.
3. Concede à role EC2 leitura de um único segredo administrativo por até 60 minutos.
4. Registra o snapshot/autorização em `evidencias/L1-autorizacao.json`.

O comando não lê o segredo, não aplica migração nem altera GRANT MySQL. Pode levar alguns minutos por causa do snapshot. Após aparecer “Autorização temporária L1 criada”, informar ao assistente para executar `apply-l1-rds.py`.

O aplicador está preparado: exige os dois resultados locais aprovados e o snapshot disponível; confere o alvo RDS e triggers novamente; usa lock; compara os campos antigos de `tb_log` por SHA-256 antes/depois; verifica as 48 tabelas e FKs; remove a política temporária ao terminar. O segredo fica somente em memória/entrada de contêiner efêmero. Nenhuma nova versão da aplicação é publicada nesta etapa de schema.

Somente após a validação da L1 no RDS será iniciada a L2, mantendo a ordem solicitada.
