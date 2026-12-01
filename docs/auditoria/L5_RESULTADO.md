# L5 — interface administrativa

Concluída localmente e publicada em 01/12/2026 após a validação L6, usando o schema e os privilégios já concluídos na L3. Ver [relatório final](L6_RESULTADO.md).

- Acesso pelo perfil, opção **Logs de auditoria**, para ADMIN/GESTOR_HOSPEDAGEM; endereço `/#/app/admin/logs`. Perfil sem permissão recebe mensagem de acesso negado. O backend continua responsável pela autorização.
- Filtros de período UTC (sete dias inicialmente, máximo de 31), domínio, evento, entidade, autor, resultado e request_id. A opção Até agora atualiza o fim do intervalo ao aplicar/atualizar. Paginação preserva o intervalo e o cursor, com Anterior/Próxima.
- Tabela com data/hora em America/Sao_Paulo e rádio UTC, evento legível, autor, alvo, resultado e motivo. Histórico importado recebe badge; ausência de dados fica explícita.
- Painel modal nativo com foco preso, Escape para fechar e retorno do foco ao botão de abertura. Exibe somente diffs permitidos, marcadores de campos textuais, correlação request_id/operation_id, dados históricos e eventos relacionados.
- Links internos validados somente para telas existentes; entidades excluídas/desativadas têm informação clara e não recebem link inválido.
- Loading, vazio, erro de lista/detalhe e nova tentativa. Requisições antigas são canceladas; existe limite de espera no cliente. Labels, cabeçalhos de tabela e navegação por teclado foram exercitados.
- Layout verificado em 1440 e 390 pixels, sem overflow horizontal da página; a tabela possui região própria de rolagem acessível.

## Testes

- Build TypeScript/Vite aprovado.
- 11 testes do frontend aprovados, incluindo paridade dos 42 eventos e 13 domínios, fusos, perfis e links.
- Cinco cenários Playwright aprovados com respostas API simuladas: filtros/cursor/fuso; detalhes por teclado; erro/nova tentativa/vazio; perfis; desktop/mobile.
- Capturas locais: `frontend/test-results/audit-1440.png` e `audit-390.png`. Relatório: `evidencias/L5-playwright.log`.

```powershell
npm.cmd run build --prefix frontend
npm.cmd test --prefix frontend
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:e2e --prefix frontend -- audit.spec.ts
```

Os testes desta etapa validam a interface com fixtures; a ligação navegador → API real → MySQL e a regressão completa serão verificadas na L6. Nenhum serviço de pagamento ou outro fluxo futuro foi implementado.
