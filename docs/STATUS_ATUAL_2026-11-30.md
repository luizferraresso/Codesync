# Estado atual — HospedJá / CodeSync

Registro histórico de 30/11. Para as alterações posteriores de banco/auditoria, API, tela de logs e testes, consultar [estado de 01/12/2026](auditoria/L6_RESULTADO.md) e [guia de validação](auditoria/GUIA_VALIDACAO.md).

**Data: 30/11/2026, Brasília.** Este documento substitui as afirmações de estado atual dos relatórios históricos de outubro e de 18/11. Evidências da entrega: [correções F01–F07](correcoes-2026-11-30/CORRECOES.md).

## Aplicação e ambientes

| Ambiente | Endereço e estado verificado |
| --- | --- |
| AWS | [Aplicação HTTPS](https://44.201.28.10/), [health](https://44.201.28.10/health), [Swagger](https://44.201.28.10/api-docs/); frontend e backend publicados juntos |
| Demonstração local | `http://127.0.0.1:3001/`; MySQL fictício em `127.0.0.1:3309`; Compose independente do RDS |
| Vite local | `http://127.0.0.1:5173/`; `.env.local` desta máquina aponta à API local em 3001; template permite API convencional em 3000 |

Código remoto publicado como release isolada `4cc56060560d6235e3e5fe79168519dc2eb7e5fb`, construída a partir de `main@4bf4939` mais as correções locais desta entrega. O deploy usa snapshot e migração aditiva 003. O checkout original da EC2 foi preservado; a publicação não é um push/merge da branch `main` do GitHub. Antes da próxima publicação pela equipe, versionar/revisar as correções locais.

## Funcionalidades efetivamente disponíveis

- Cadastro de cliente e guia, login, consulta/edição de perfil, troca de senha e revogação de sessões.
- Catálogo e detalhes de hotéis, quartos e guias, com busca/filtros locais na interface. Dados públicos reais; imagens de hospedagem continuam ilustrativas.
- Guia cadastrado fica PENDENTE e não aparece publicamente. ADMIN lista, consulta, aprova e reprova pela API/Swagger, com justificativa e proteção contra nova decisão.
- Catálogo revalida ao voltar à tela ou à aba e possui atualização manual. Navegação desktop fixa no topo e navegação móvel embaixo.
- Criação, consulta e cancelamento permitido de rascunhos de reserva. Cancelamento/pagamento preliminar coordenados por transação e bloqueio.
- Lançamentos administrativos preliminares de pagamento, ocorrências e análise humana pela API, conforme permissões.
- Auditoria HTTP em `tb_log` e Winston, com dados sanitizados e garantia best-effort.

## Limites de produto

O produto continua acadêmico, sem checkout comercial. Reserva PENDENTE não significa hospedagem contratada, não vincula quarto nem bloqueia estoque. Disponibilidade por período, cotação, confirmação, Mercado Pago/estorno, regra de sete dias, contratação/avaliação de guias, SAC/DeepSeek, penalidades, recuperação de senha por e-mail e 2FA ainda exigem implementação.

Não há painéis completos de administrador, hotel ou guia. A administração nova de guias é por API/Swagger. Favoritos ficam em memória da sessão. As oito tabelas setoriais de log estão modeladas, mas os eventos atuais continuam em `tb_log`; não existe distribuição automática por domínio nesta entrega. Histórico de reserva/pagamento é diferente da auditoria de ações.

As três listagens públicas na AWS retornaram vazias na validação. Isso reflete o banco hospedado; não é falha do frontend e não foi substituído por dados fictícios. As contas e hotéis do seed existem exclusivamente no ambiente local da demonstração.

## Banco, hospedagem e operação

- MySQL: 40 tabelas, 68 FKs; CPF obrigatório/único, verificadores de CPF/CNPJ e migrações 001–003.
- RDS atual conferido: MySQL 8.4.11, privado, criptografado, backups automáticos com retenção de 1 dia, conexão da aplicação em TLSv1.3.
- Aplicação remota segue sem privilégio ALTER. A permissão temporária para ler o segredo de migração foi removida após a operação.
- Snapshot `hospedja-pre-fixes-20261130` confirmado disponível antes da migração.
- HTTPS e renovação do certificado ativos; Security Group público permite 80/443; RDS 3306 recebe somente o Security Group da EC2.
- Processo da API como usuário `node`; candidato valida schema, HTML, bundle, OpenAPI e autenticação das rotas antes da promoção.
- Backup privado da configuração e contêiner anterior preservados. Uma restauração completa do snapshot não foi ensaiada nesta etapa.

## Qualidade desta entrega

229 testes de backend em 21 suítes, 7 unitários do frontend, 12 de navegador com API simulada, 23 cenários adicionais com navegador/API/MySQL reais, 4 de migração/preflight e 8 simulações do deploy passaram. O build TypeScript/Vite e Docker passou. A publicação foi verificada por GETs HTTPS e navegador real sem gravações de teste no RDS. As evidências estão na pasta da correção.

Os 16 testes de integração MySQL 8.0/8.4 executados na revisão anterior permanecem registrados no relatório histórico; não são contabilizados como uma nova execução nesta correção. A suíte adicional desta entrega confirmou novamente a integração com o MySQL local e a migração no RDS real.

## Próximas etapas planejadas

[Planos técnicos](PLANOS_TECNICOS_PROXIMAS_ETAPAS.md) descrevem Mercado Pago e logs por domínio. São propostas para execução futura: nenhum gateway, SDK de pagamento, webhook, nova tabela setorial ou tela de auditoria foi implementado agora. Disponibilidade/cotação/estoque são pré-requisitos para cobrar uma reserva real.
