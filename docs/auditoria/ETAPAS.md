# Execução da auditoria por domínio

Ordem obrigatória: L0 → L1 → L2 → L3 → L4 → L5 → L6. Alterações em produção que exijam segredo administrativo, snapshot ou GRANT aguardam ação manual do responsável.

**Pausado a pedido do responsável em 01/12/2026.** Estado de retomada, testes e pendências em [PAUSA.md](PAUSA.md).

| Etapa | Estado | Evidência |
| --- | --- | --- |
| L0 | Concluída | [Resultado e decisões](L0_RESULTADO.md); nove testes; zero triggers no banco local e RDS, consulta administrativa confirmada |
| L1 | Concluída no RDS | [Resultado](L1_RESULTADO.md); 9/9 cenários em MySQL 8.0 e em 8.4; suíte completa 239/239; 288 registros preservados |
| L2 | Em implementação local | Contrato síncrono, transações e produtores; sem worker/outbox para sucessos |
| L3 | Não iniciada | Escrita dupla, backfill, reconciliação e cutover |
| L4 | Não iniciada | API de consulta e permissões |
| L5 | Não iniciada | Interface administrativa |
| L6 | Não iniciada | Validação integrada final |
