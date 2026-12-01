# L0 — inventário e catálogo de eventos

Data: 01/12/2026, Brasília. Base: `branch-Luiz@d2c9212`.

## Aceite concluído

- Código de auditoria, rotas, serviços, controllers, schema e CLI de bootstrap inspecionados.
- Catálogo v1 em [Markdown](CATALOGO_EVENTOS_V1.md) e [JSON](catalogo-eventos.v1.json): 13 domínios, 42 eventos atuais/futuros e todas as 26 rotas mutantes atuais. Cada entrada define produtor, destino, campos, transação, retenção e leitura.
- Oito destinos setoriais já existentes e cinco a criar confirmados. Sucessos atuais ainda passam por `tb_log`; o catálogo não ativa a refatoração.
- Banco local: MySQL 8.0.46, consulta com administrador, zero triggers.
- RDS: MySQL 8.4.11, consulta administrativa em `2026-12-01 03:19:56.713420 UTC`, zero triggers confirmadas em `information_schema.TRIGGERS` com privilégio suficiente.
- A conta DML retornava zero linhas sem poder confirmar ausência. O inventário registra expressamente essa limitação e os testes impedem tratar resultado vazio sem privilégio como prova.
- O responsável concedeu acesso temporário a um segredo administrativo. Consulta apenas SELECT/SHOW, segredo somente em memória/entrada de contêiner efêmero; política `HospedjaAuditInventoryL0ReadOnly` removida e ausência confirmada após a consulta. Nenhum schema, dado ou GRANT do MySQL foi alterado.
- Nove testes da L0 passaram, incluindo cobertura das rotas reais e interpretação dos privilégios de metadados.

## Decisões vinculantes para L1–L6

Sucessos críticos: evento e negócio na mesma transação. Falhas/negações: transação independente após rollback. UUID por evento, request/operation para correlação. Um cadastro de guia gera evento de usuário e de guia, distintos e correlacionados.

Nenhum texto livre vira valor anterior/novo ou motivo de auditoria. Campos livres permitidos aparecem somente como marcador de alteração; CPF/CNPJ/documentos, credenciais, tokens e mensagens não entram nos eventos. Foi identificado que o motivo livre de reprovação hoje chega ao log genérico: será substituído por motivo controlado na L2, sem remover o motivo de negócio em `tb_guia`.

Gestores só poderão ler HOTEL, QUARTO e GESTOR com vínculo ativo ao hotel conferido no servidor. Os outros domínios são ADMIN. Retenção desta primeira versão: preservação sem expurgo automático, inclusive legado; não há autorização para DROP de `tb_log`.

CLI/bootstrap e SQL direto não produzem hoje a mesma auditoria HTTP. A CLI deve integrar o contrato na L2; SQL direto não será declarado auditado automaticamente, pois não há triggers.

Eventos desconhecidos de HTTP são tratados como tentativa de segurança com nome fixo. Legado desconhecido/sem vínculo permanece restrito em `tb_log`; não se presume o alvo de CADASTRO usando o estado atual das entidades.

## Evidências

`evidencias/L0-local.json`, `L0-rds.json`, `L0-rds-admin.json` e resultados SSM correspondentes. O JSON administrativo é o resultado autoritativo para o RDS; a consulta com conta DML permanece como evidência da limitação encontrada. Scripts reproduzíveis: `scripts/audit-inventory.js`, `L0-inventario-rds.sh` e `L0-inventario-rds-admin.sh`.
