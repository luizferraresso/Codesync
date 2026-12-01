# Execução da auditoria por domínio

Ordem obrigatória: L0 → L1 → L2 → L3 → L4 → L5 → L6. Alterações em produção que exijam segredo administrativo, snapshot ou GRANT aguardam ação manual do responsável.

**Retomado em 01/12/2026 a pedido do responsável.** [PAUSA.md](PAUSA.md) preserva o estado histórico do commit de pausa.

| Etapa | Estado | Evidência |
| --- | --- | --- |
| L0 | Concluída | [Resultado e decisões](L0_RESULTADO.md); nove testes; zero triggers no banco local e RDS, consulta administrativa confirmada |
| L1 | Concluída no RDS | [Resultado](L1_RESULTADO.md); 9/9 cenários em MySQL 8.0 e em 8.4; suíte completa 239/239; 288 registros preservados |
| L2 | Concluída; publicada com L3 | [Resultado](L2_RESULTADO.md); 330 testes unitários/HTTP; 13 cenários transacionais; 16 testes MySQL da CI; cobertura atendida |
| L3 | Concluída no RDS | [Resultado](L3_RESULTADO.md); 303 registros classificados, legado preservado, tb_log somente leitura à aplicação, política removida; 15 cenários MySQL locais |
| L4 | Concluída e publicada | [Resultado](L4_RESULTADO.md); 12 cenários MySQL por versão, cursor, timeout, sanitização e isolamento de gestores |
| L5 | Concluída e publicada | [Resultado](L5_RESULTADO.md); build, 11 testes frontend e cinco cenários específicos Playwright; desktop/mobile e teclado |
| L6 | Automatizada concluída; validação pessoal pendente | [Relatório final](L6_RESULTADO.md); [guia pessoal](GUIA_VALIDACAO.md); 380 backend, 11 frontend, 19 cenários Playwright, MySQL 8.0/8.4 e AWS verificados |

Complemento solicitado em 01/12/2026: [Arquivo legado](ARQUIVO_LEGADO.md), consulta ADMIN de todos os registros preservados da `tb_log`, incluindo não mapeados; 395 testes backend, sete cenários MySQL específicos e 23 cenários Playwright. O responsável já confirmou acesso ADMIN real aos logs na AWS.
