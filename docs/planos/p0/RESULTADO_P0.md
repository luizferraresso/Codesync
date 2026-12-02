# Resultado da P0 — áreas profissionais e cadastros

Data local da entrega: **01/12/2026 (America/Sao_Paulo)**.

**P0 concluída no escopo de definição de contratos e preparação da homologação local.** P1–P7 ainda não foram implementadas e a AWS/RDS de produção não foi acessada ou alterada nesta etapa.

## Entregas

- [Definições e aceite](P0_DEFINICOES_E_ACEITE.md): campos obrigatórios, privacidade, propriedade, transições, aprovação, concorrência e limites de foto/recuperação.
- [Contrato OpenAPI](contratos.openapi.json): **55 schemas e 66 operações futuras**, incluindo guia, hotel/quartos, solicitação, revisão, fotos, ADMIN e recuperação. Documento separado do Swagger ativo, com destino reservado `.invalid`.
- Tipos TypeScript correspondentes em `frontend/src/api/contracts/professional-p0.ts`, gerados por `scripts/p0-contracts.cjs`. Não foram conectados às telas ou ao cliente HTTP atual.
- [Homologação local reproduzível](HOMOLOGACAO.md): Compose próprio, site/API em **http://127.0.0.1:3106/**, MySQL em rede interna e volume exclusivo, gateway local Nginx, sem credenciais da AWS.
- [Evidência técnica local](validacao-local.json): respostas HTTP, contagens, rede e configuração de auditoria, sem dados pessoais ou segredos.

## Validações executadas

| Verificação | Resultado |
| --- | --- |
| OpenAPI formal | Aprovado com `openapi-spec-validator 0.7.2` |
| Casos positivos/negativos de schema | **25/25**, incluindo campos administrativos recusados, tipos monetários de entrada/resposta, endereço e versões |
| Referências, IDs de operação, segurança declarada e geração de tipos | 55 schemas / 66 operações coerentes; tipos sincronizados |
| TypeScript | `tsc --noEmit` aprovado após a versão final dos DTOs |
| Testes existentes do frontend | **13/13** aprovados |
| Build da aplicação atual no Docker | Aprovado, incluindo TypeScript/Vite; aviso existente de importação estática/dinâmica do Capacitor não impede o build |
| Smoke HTTP local | **11/11** respostas esperadas |
| Banco local | **48 tabelas atuais**, zero usuários/hotéis/quartos/guias e zero registros em `tb_log`; nenhum schema P1 aplicado |
| Isolamento | API/DB somente na rede interna; sem portas de API/MySQL publicadas; gateway somente em `127.0.0.1:3106` |
| Auditoria local | Controle `DOMAIN_ONLY`, `legacy_readonly=1`; não replica revogações de GRANT de produção |

Os casos de schema verificam o **contrato**, não a execução de permissões ou fluxos futuros. Os testes HTTP comprovam a versão atual no ambiente separado. Novas rotas ausentes continuam 404; `/guias/me` ainda retorna 422 pela rota genérica atual `/:id`, conforme documentado. Recuperação de senha, uploads e aprovação pelas novas telas não estão disponíveis nesta P0.

O primeiro acesso local por porta direta da API não funcionou com a rede interna do Docker. Foi acrescentado o gateway Nginx na rede frontal, mantendo API/DB isolados; o acesso por `127.0.0.1:3106` foi então validado. Não foi liberada a API na rede externa para contornar o isolamento.

As consultas/falhas HTTP de teste podem criar eventos reais de auditoria no banco **local**; não são eventos históricos importados nem cadastros de negócio fictícios. As contas ADMIN/AWS existentes não são copiadas para essa homologação.

## Decisões do responsável e ações pendentes

1. **Respondido:** um perfil profissional por conta nesta entrega; sem conversão automática de contas GUIA/GESTOR e sem múltiplos perfis.
2. **Respondido:** a equipe ainda não tem domínio nem remetente. P0 registra essa ausência e permite preparar o código; **o envio real em P2 depende de escolher um endereço controlado pela equipe e confirmar a verificação do SES**. Em sandbox, os destinatários de teste também precisam estar verificados. Não houve compra ou criação de serviço pago.
3. **Nenhum comando manual, permissão RDS/IAM ou aprovação de produção é necessário agora.** S3, e-mail real e migrações de produção serão tratados nas respectivas etapas.

Os critérios documentais/técnicos de P0 foram atendidos. A próxima etapa prevista é **P1 — dados, permissões e auditoria**, mediante continuidade solicitada pelo responsável. Os arquivos desta entrega pertencem à `branch-Luiz`; o commit de P0 não altera a `main`.
