# Ponto de retomada — 01/12/2026

Trabalho pausado a pedido do responsável. Este commit salva uma implementação em andamento na `branch-Luiz`; não representa conclusão da refatoração nem autorização de implantação.

## Estado por etapa

- L0 concluída: catálogo de 13 domínios, 42 eventos atuais/futuros e 26 rotas mutantes. Consulta administrativa confirmou zero triggers no RDS.
- L1 aplicada e validada no RDS: 48 tabelas no schema, 288 registros genéricos preservados, FKs de auditoria com SET NULL. Snapshot `hospedja-pre-audit-l1-20261201035443`. Política temporária removida.
- L2 em andamento local: contrato, allowlists, sanitização, transação compartilhada e produtores integrados. Falhas são gravadas depois do rollback em transação independente. A abordagem é síncrona, sem outbox.
- L3, L4, L5 e L6 não iniciadas.

Na AWS, a aplicação anterior continua escrevendo na `tb_log`. O código L2 não foi publicado. Não houve backfill, escrita dupla, cutover ou revogação de escrita no legado. Ainda não existem API e tela administrativas de logs por domínio.

## Evidências e limite da validação

- L1: 9/9 cenários em MySQL 8.0 e 9/9 em MySQL 8.4.
- L2: 307/307 testes Jest, 23 suítes; 11/11 cenários com MySQL real local em schemas fictícios isolados.
- Verificação sintática: 50 arquivos sem erros. Integridade: 48 tabelas, nenhum problema.
- Na checagem antes do commit, todos os 307 testes continuaram aprovados, mas `npm run test:coverage` retornou falha: cobertura global de funções **64,57%**, abaixo do mínimo **65%**. Corrigir a cobertura ao retomar a L2; o mínimo não foi reduzido. O workflow remoto utiliza esse comando e pode falhar por esse motivo.
- Parte das suítes antigas de negócio usa mocks explícitos do invólucro de auditoria. A atomicidade foi exercitada separadamente nos testes MySQL; a suíte final L6 ainda deve ampliar essa cobertura.

Os JSONs de evidência estão em `evidencias/`. Logs de execução e cobertura gerada continuam locais e ignorados pelo Git.

## Próximas ações, mantendo a ordem solicitada

1. Retomar L2: revisar casos de borda, completar cobertura e critérios de aceite, consolidar o relatório e apresentar resumo antes de avançar.
2. L3: escrita dupla com mesmo UUID, marco UTC/ID máximo, backfill com checkpoint, reconciliação e preparação da revogação de escrita da aplicação em `tb_log`. Preservar legado irrecuperável, sem heurísticas ou diffs inventados.
3. L4: consulta unificada, filtros, cursor composto, timeout e permissões ADMIN/gestores estritamente limitados aos próprios hotéis.
4. L5: tela acessível, filtros, detalhes sanitizados e alternância São Paulo/UTC.
5. L6: validação integrada de transações, concorrência, exclusões, deduplicação, retomada do backfill, API e Playwright.
6. Implantação posterior somente após validação e ações manuais necessárias. Não reutilizar nem ampliar autorizações administrativas expiradas.

A exclusão local preexistente de `teste.java` foi deixada fora deste commit. O manifesto do commit preserva a entrada desse arquivo, pois ele continua versionado no remoto.
