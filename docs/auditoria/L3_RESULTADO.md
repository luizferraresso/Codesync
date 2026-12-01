# L3 — transição e backfill do legado

Implementada e validada **localmente e no RDS** em 01/12/2026. Snapshot `hospedja-pre-audit-l3-20261201154110`; release publicada `4b16fe4a7d2817212afa2e3ec7ad94279b23d76f`. Política temporária removida e ausência confirmada no IAM.

## Resultado em produção

- Escrita dupla confirmada por uma recusa HTTP sem credenciais, com mesmo UUID nos dois destinos.
- Cutover em **2026-12-01 15:50:05.572776 UTC**, máximo `id_log=303`.
- 303 registros classificados: 18 históricos importados, sete eventos nativos já presentes e 278 preservados exclusivamente no legado (274 produtores desconhecidos e quatro sem ID recuperável). Os 25 mapeados pertencem a SEGURANCA.
- Reconciliação sem lacunas, ausências de origem/destino, divergências, duplicatas ou linhas após o marco.
- Os 302 registros do prefixo capturado antes da prova foram preservados integralmente: SHA-256 `a98e00544921a1008dbb6784b6276a25061c3eb25bad33372f184c424c4739a1`. O registro 303 é a própria prova de escrita dupla, também preservada.
- 49 instruções de privilégios aplicadas à conta `hospedja_app@%`, preservando os outros destinos. Após reconexão, INSERT/UPDATE/DELETE da `tb_log` foram efetivamente negados; leitura permaneceu permitida. As tentativas foram revertidas, sem inserir dado de teste no arquivo.
- Estado final: `write_mode=DOMAIN_ONLY`, `legacy_readonly=1`. Nova recusa HTTP registrada somente no destino setorial, sem cópia genérica. Frontend, API, TLS, preflight e saúde aprovados. Zero triggers novamente confirmado administrativamente.
- Evidências: `L3-deploy-rds.json`, `L3-finish-rds.json`, `L3-finish-operacao.json`, em `evidencias/`. Nenhum segredo foi persistido nos relatórios ou fornecido por argumento de processo.

## Critérios implementados

- `DUAL`: serviço grava negócio, destino canônico e cópia sanitizada em `tb_log` na mesma transação, com o mesmo UUID, request_id e operation_id. Falha da ponte reverte tudo. Replay não duplica nenhum destino.
- O controle é lido com lock compartilhado. Cutover obtém lock exclusivo, fixa UTC + máximo `id_log` e muda para `DOMAIN_ONLY`; chamadas seguintes não escrevem na tabela genérica.
- Backfill em lotes de até 1.000, com checkpoint persistido e serializado por linha. Importações, classificação e avanço do checkpoint confirmam juntos. Falha no meio de um lote reverte o lote completo; retomada não duplica.
- Execuções anteriores ao corte podem ser estendidas para o novo máximo; depois do corte, o máximo fica fixo. Registros posteriores ao limite são sinalizados e bloqueiam a confirmação de somente leitura.
- Mapeamento exato por produtor/ação/operação. Ações desconhecidas, cadastros sem ID recuperável e vínculos antigos de gestor que guardavam ID do hotel permanecem exclusivamente no arquivo `tb_log`, com classificação técnica `NAO_MAPEADO`. Não se usa o estado atual para reconstruir história.
- Importações preservam a data original e IDs originais, mesmo quando a FK viva já foi anulada. Request/operation, motivo e diff desconhecidos permanecem nulos. Textos livres antigos ficam restritos ao legado; não são copiados para os novos campos.
- Eventos nativos já presentes são reconhecidos pela cópia de UUID e seus fatos, sem inserir outro evento nem marcá-los falsamente como importações históricas.
- Reconciliação compara volumes por domínio/resultado, checkpoint, correspondência entre origem/destino, identidade, fatos, timestamps e correlações; detecta alvos ausentes, divergências, duplicatas e linhas após o corte. Amostra somente UUIDs de request_id conhecidos.
- O gerador de GRANT apenas produz SQL para revisão. Preserva as permissões dos outros destinos antes de retirar INSERT/UPDATE/DELETE globais do schema. Roles, direitos globais ou DDL inesperados exigem revisão manual.
- Confirmação de `legacy_readonly` exige reconciliação aprovada e consulta dos GRANTs da conta real da aplicação após reconexão. Nenhum DROP é executado.

## Validação local

| Conjunto | Resultado |
| --- | --- |
| Jest unitário/HTTP | 364/364; 27 suítes |
| Cobertura global | 83,08% statements; 79,30% branches; 69,26% funções; 85,57% linhas; todos os mínimos atendidos |
| Integração específica L3 | 15/15 cenários MySQL reais |
| Integração da CI após escrita dupla | 16/16, três suítes |
| Pacote Docker de produção | Build linux/amd64 aprovado, frontend compilado e incluído |
| Smoke do pacote | Frontend, saúde da API, recusa anônima 401, auditoria e reconciliação com conta de banco restrita aprovados |

A reconciliação do cenário fictício terminou com 15 linhas de origem: nove mapeadas e seis preservadas como legado não mapeado; zero lacunas, alvos ausentes, divergências ou duplicatas. Não são números do RDS.

Evidências: `evidencias/L3-integracao.json`, `L3-reconciliacao-local.json`, `L3-image-smoke.json`. Logs de cobertura/build são locais e ignorados pelo Git. Imagem preparada: `hospedja:audit-l3-20261201`. O ID exato está no smoke JSON.

O pacote está disponível para inspeção local em `http://127.0.0.1:3002`, conectado somente ao schema fictício dessa validação. Esta versão ainda não tem a tela de logs, que pertence à L5.

## Comandos operacionais preparados

```powershell
node scripts/audit-transition.js backfill
node scripts/audit-transition.js reconcile
node scripts/prepare-audit-readonly.js
node scripts/audit-transition.js cutover --confirm-cutover
node scripts/audit-transition.js backfill
node scripts/audit-transition.js reconcile
# Executar o plano de GRANT apenas com conta administrativa, depois de validado.
# Reconectar a aplicação e conferir leitura permitida/escrita negada.
node scripts/audit-transition.js confirm-readonly
```

Em produção, os arquivos de relatório/plano ficam em `/tmp/hospedja-audit` no contêiner. Localmente ficam em `docs/auditoria/evidencias`. Os comandos não recebem nomes de tabelas ou expressões SQL do usuário.

## Ação manual realizada para o RDS

A sessão foi renovada pelo responsável e o helper abaixo foi executado antes da operação. Os comandos ficam registrados para rastreabilidade; não repetir esta autorização concluída:

```powershell
python 'C:\Arquivos de Aula\Codesync\operacao-aws-2026-10-29\aws.py' login
python 'C:\Arquivos de Aula\Codesync\Codesync\scripts\authorize-domain-audit-transition.py'
```

O primeiro comando renova a sessão pelo navegador. O segundo confere os testes e a conta, cria um snapshot novo, espera `available` e concede por até 60 minutos à role EC2 acesso a um único segredo administrativo. Ele não lê esse segredo nem altera schema, dados ou GRANT MySQL. Informar a conclusão ao assistente. A autorização antiga L1 não será reutilizada.

Depois dessa ação, a aplicação testada será colocada em escrita dupla; a validação de uma recusa HTTP sem credenciais permitirá conferir a trilha nova sem criar usuário/hotel fictício em produção. O legado será preservado e reconciliado, o corte será marcado, o restante será processado e os GRANTs revisados serão aplicados. A política temporária deve ser removida ao finalizar ou falhar, sem estender seu prazo automaticamente.

## Cuidados de aplicação e recuperação

- Antes do backfill, registrar máximo e impressão digital dos registros legados limitados a esse máximo; conferir os mesmos registros depois. Novos eventos legítimos posteriores ficam fora dessa comparação.
- Não revogar escrita enquanto a aplicação anterior ainda estiver ativa ou a reconciliação estiver divergente. Novas tabelas precisam de privilégios explícitos depois da retirada do DML global do schema.
- Depois da revogação, reconectar a aplicação para validar seus privilégios efetivos. A imagem anterior à L2 não é opção de rollback automático: ela depende da escrita genérica. Recuperação deve usar imagem compatível com o controle novo ou um procedimento administrativo específico, mantendo o snapshot e o legado.
- O DDL L1 não é repetido por esta etapa. Não restaurar snapshots nem apagar registros automaticamente.

O procedimento de privilégios segue a documentação oficial de [GRANT](https://dev.mysql.com/doc/refman/8.4/en/grant.html), [REVOKE](https://dev.mysql.com/doc/refman/8.4/en/revoke.html) e [efeito das alterações de privilégios](https://dev.mysql.com/doc/refman/8.4/en/privilege-changes.html).
