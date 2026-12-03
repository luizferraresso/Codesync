# L2 — contrato e gravação transacional

Concluída localmente em 01/12/2026. A aplicação na AWS continua na versão anterior; esta etapa não alterou schema, dados ou permissões no RDS.

## Critérios de aceite

- `domain-audit.service.js` valida a matriz de eventos, UUIDs, IDs, resultados, origens, perfis e datas UTC reais. Eventos e domínios desconhecidos são recusados. Motivos são exclusivamente mensagens controladas pelo servidor.
- Campos enum, numéricos, IDs e datas seguem allowlists. Textos permitidos produzem apenas `changed: true`. CPF, CNPJ, senha/hash, JWT/token e mensagens não entram no diff. Nenhum nome de tabela ou coluna vem de HTTP.
- `domain-audit.repository.js` utiliza os 13 destinos fixos e valores parametrizados. UUID repetido com os mesmos fatos é idempotente; divergência de evento, resultado, alvo, autor/perfil, sujeito, hotel, origem, motivo ou diff gera conflito.
- `audit/transaction.js` controla uma única conexão por unidade de trabalho via AsyncLocalStorage. O pool encaminha as consultas dos repositórios para essa conexão; conexões emprestadas pelos serviços antigos não podem confirmar antes da auditoria. Falha aninhada marca a transação externa para rollback mesmo se for capturada pelo chamador.
- Sucessos críticos são gravados antes do commit. Falha na auditoria reverte negócio e eventos da unidade de trabalho. Falhas/negações são gravadas somente após rollback/liberação, em outra transação; a API aguarda a persistência. A gravação independente recusa execução dentro de transação ainda ativa.
- Indisponibilidade total retorna 503 e um alerta operacional com identificadores, sem confirmar o negócio. Não se promete persistência de falhas se o próprio banco estiver indisponível.
- Produtores integrados: autenticação, senha, usuário, hotel/quarto/guia, aprovação/reprovação de guia, gestor, reserva, pagamento preliminar, ocorrência e bootstrap administrativo. Cadastro de guia gera dois eventos correlacionados na mesma transação.
- Middleware inicializa correlação e metadados HTTP controlados; não duplica sucessos. O error-handler aguarda falhas de validação, transporte e segurança, inclusive GET. Winston permanece operacional, sem payload/motivo livre.
- Gravação síncrona: outbox/worker não se aplica a esta implementação. Não há fila assíncrona de sucesso.

## Validação

| Conjunto | Resultado |
| --- | --- |
| Jest unitário/HTTP | 330/330, 25 suítes |
| Cobertura global | 86,67% statements; 82,81% branches; 69,64% funções; 89,28% linhas; mínimos preservados e atendidos |
| Cenários transacionais específicos em MySQL local | 13/13 |
| Suíte MySQL da CI executada localmente | 16/16, três suítes |

Os cenários incluem rollback de criação/alteração, rollback de senha e token_version, falha no segundo evento do cadastro de guia, falha de auditoria independente, negação de login, sanitização da reprovação, produtores por domínio, concorrência/replay de UUID e ausência de duplicação HTTP. As suítes reais usam schemas fictícios isolados no MySQL local 3309; nenhum seed foi aplicado ao RDS.

Evidências: `evidencias/L2-integracao.json`, `evidencias/L2-db-jest.json`, `evidencias/L2-cobertura-retomada.log` (log local ignorado pelo Git).

## Execução manual dos testes

```powershell
npm.cmd run test:coverage
docker start codesync-revisao-demo-db-1
node docs/auditoria/test-l2.cjs
node docs/auditoria/run-db-tests.cjs
```

Aguarde o MySQL iniciar antes dos dois últimos comandos. Esses runners locais criam schemas próprios e os preservam para inspeção. As credenciais existentes nos runners são exclusivamente fictícias do contêiner de demonstração.

## Próxima etapa

L3 implementará a ponte temporária para `tb_log`, o marco de cutover, backfill idempotente e reconciliação. A versão L2 isolada não deve ser implantada antes dessa transição. Consultas administrativas e interface pertencem às etapas L4 e L5.
