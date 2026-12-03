# Plano de ação: áreas profissionais, cadastros, fotos e recuperação de senha

Data: **01/12/2026**. Base inspecionada: `branch-Luiz`, após o commit `0f2082b`.

**Status: planejamento para execução futura.** Este documento não implanta funcionalidades, não executa migrações e não provisiona serviços AWS. Os nomes de rotas/tabelas novos abaixo são propostas de contrato; serão consolidados no início da implementação.

**P0 executada:** [definições, decisões e contratos](p0/P0_DEFINICOES_E_ACEITE.md), [resultado da validação](p0/RESULTADO_P0.md) e [homologação local](p0/HOMOLOGACAO.md).

**Atualização de 02/12/2026: P1–P7 implementadas** com as simplificações registradas em [ESTADO_ATUAL](../ESTADO_ATUAL.md):
- edição publicada volta a rascunho, sem versão paralela;
- fotos em volume da EC2, e não no S3;
- SES em sandbox.

Os testes estão em `docs/planos/p1/` e a operação AWS em `docs/planos/p7/`. O texto abaixo preserva o planejamento original.

## 1. Resultado esperado

Permitir que o guia mantenha sua apresentação profissional e que o gestor mantenha suas hospedagens e tipos de quarto pelo frontend, incluindo fotos. O ADMIN terá telas para cadastrar, revisar, corrigir e aprovar os recursos. Cada pessoa usará sua própria conta. A recuperação de senha funcionará por e-mail no site, inclusive quando solicitada pelo Android.

A primeira entrega abrange cadastro e manutenção do catálogo. Agenda de passeios, disponibilidade por datas, reservas comerciais confirmadas, cobrança e repasses não integram esta etapa.

## 2. Base existente e lacunas confirmadas

| Tema | Já existe no projeto | Falta entregar |
| --- | --- | --- |
| Guia | Cadastro público, conta GUIA, ficha pendente, aprovação/reprovação e edição pelo proprietário na API | Área profissional, formulário de manutenção, reenvio após reprovação e galeria |
| Hospedagem | CRUD de hotéis/quartos na API; vínculo gestor–hotel em `tb_admin_hotel` | Cadastro completo pelo frontend, solicitação/aprovação de nova hospedagem e painel de manutenção |
| Acesso | Perfis e verificação de vínculo ativo no backend | Menus e rotas profissionais; consultas dos próprios recursos, incluindo pendentes/inativos |
| Endereço | `tb_endereco`, vinculada ao hotel | Validação, serviço, API e formulário integrados ao cadastro |
| Fotos | `tb_imagem_hospedagem` e `tb_foto_tipo_quarto` | Upload, armazenamento, processamento, permissões, capa/ordem e exibição; fotos de guia ainda precisam de tabela |
| Senha | Troca autenticada e `token_version` para invalidar sessões | Solicitação por e-mail, token de recuperação e telas de redefinição |
| Auditoria | Serviço por domínio e operações de negócio auditadas | Registrar os novos eventos e campos permitidos sem voltar a escrever em `tb_log` |

Fontes locais principais: `src/services/catalog.service.js`, `src/services/auth.service.js`, `src/services/manager.service.js`, `src/services/guide-approval.service.js`, `src/routes/`, `src/validators/schemas.js`, `database/01_schema.sql`, `src/audit/` e `frontend/src/App.tsx`.

As rotas `/guia/*`, `/hotel/*` e `/forgot-password` ainda exibem telas de recurso indisponível. O login hoje retorna ao catálogo e só recupera destinos iniciados por `/app/`; isso precisará incluir destinos profissionais de uma lista interna permitida.

## 3. Regras propostas para aprovação e propriedade

| Operação | GUIA | GESTOR_HOSPEDAGEM | ADMIN |
| --- | --- | --- | --- |
| Consultar/editar ficha de guia | Somente a própria ficha vinculada a `id_usuario` | Não | Todas |
| Aprovar guia ou alteração sujeita a revisão | Não | Não | Sim |
| Consultar/editar hotel e quartos | Não | Somente hotéis com vínculo ativo | Todos |
| Gerenciar fotos | Da própria ficha | Dos próprios hotéis/quartos | De todos os recursos |
| Aprovar nova hospedagem, vincular/remover gestores e bloquear publicação | Não | Não | Sim |
| Recuperar senha | Da própria conta, pelo e-mail cadastrado | Igual | Igual; ADMIN não visualiza senha de terceiros |

Um usuário autenticado poderá solicitar uma hospedagem e acompanhar seu próprio rascunho **antes** de ter perfil de gestor. Esse acesso será exclusivo às rotas de solicitação, sem conceder acesso geral a hotéis. A aprovação cria o vínculo ativo e concede o perfil de gestor quando compatível.

Hoje `tipo_usuario` representa um único perfil. O responsável confirmou em P0 que cada conta terá uma função profissional nesta entrega: ADMIN permanece ADMIN; CLIENTE pode pedir habilitação explícita e aprovada, mantendo ID e histórico. Uma conta GUIA não será convertida automaticamente em GESTOR, nem o inverso. Múltiplos perfis na mesma conta ficam fora desta entrega.

Campos de identidade, titularidade, perfil, vínculo, status administrativo e aprovação nunca serão livremente alterados pelo formulário do proprietário. O backend verifica cada requisição; esconder botões não substitui a autorização.

## 4. Ordem de execução e entregáveis

Executar uma etapa por vez, com revisão dos critérios de aceite antes da seguinte. Usar `branch-Luiz`, PRs pequenos e integração à `main` após os checks e revisão da equipe, preservando todas as branches.

| Etapa | Entrega principal | Dependência | Esforço inicial estimado |
| --- | --- | --- | --- |
| P0 | Contratos, matriz de acesso e desenho dos dados | Nenhuma | 1–2 dias de trabalho |
| P1 | Base de permissões, consultas próprias e schema aditivo | P0 | 3–5 dias |
| P2 | Recuperação de senha completa | P1 | 2–4 dias |
| P3 | Serviço de fotos e componentes reutilizáveis | P1 | 3–5 dias |
| P4 | Área do guia | P2 e P3 | 3–4 dias |
| P5 | Área da hospedagem, quartos e gestores | P2 e P3 | 4–6 dias |
| P6 | Administração e publicação dos cadastros | P4 e P5 | 2–4 dias |
| P7 | Testes integrados, publicação e manual atualizado | P6 | 2–3 dias |

Estimativa total: **20–33 dias de trabalho de uma pessoa com familiaridade no projeto**, sujeita à revisão em P0. Não corresponde a prazo garantido de calendário; aprovação de e-mail na AWS, disponibilidade da equipe e decisões de produto podem alterar o prazo. P2 e P3 são tecnicamente independentes após P1, caso a equipe decida dividir a execução.

### P0 — Consolidar regras e contratos

1. Confirmar os campos obrigatórios de guia, hotel, endereço e quarto e quais contatos poderão aparecer publicamente.
2. Adotar o fluxo proposto para hospedagens: `RASCUNHO → ENVIADA → EM_ANALISE → APROVADA/REPROVADA`; permitir correção e reenvio após reprovação.
3. Separar publicação, aprovação e bloqueio: usuário bloqueado não recupera acesso operacional por ter uma ficha aprovada.
4. Definir revisão de alterações: apresentação pública e fotos serão submetidas como revisão; a versão já aprovada permanece visível até a decisão. Diária e quantidade de quartos podem ter atualização imediata auditada; titularidade/endereço exigem revisão.
5. Propor limite inicial de 10 fotos por recurso, 5 MiB por arquivo, JPEG/PNG/WebP e uma capa. São parâmetros de produto a validar, não limites atuais do sistema.
6. Definir se haverá domínio próprio para o site/remetente. Preparar ambiente de homologação separado do RDS de produção para os testes com contas e arquivos.
7. Registrar os contratos no OpenAPI e nos tipos TypeScript, com exemplos sem dados pessoais reais.

**Aceite:** campos, transições, matriz de acesso, limites de fotos e casos de múltiplos perfis documentados; nenhuma concessão de ADMIN pelo cadastro público.

### P1 — Preparar dados, autorização e auditoria

1. Criar migrações aditivas após a última numeração existente; testar atualização de banco já populado e execução repetida segura.
2. Reaproveitar `tb_hotel`, `tb_tipo_quarto`, `tb_endereco`, `tb_guia`, `tb_admin_hotel` e as duas tabelas de fotos existentes.
3. Adicionar estruturas propostas:
   - `tb_solicitacao_hospedagem`: solicitante, hotel em rascunho, estado, versão, datas UTC e decisão administrativa. O hotel fica `INATIVO` até a primeira aprovação; apenas o solicitante e ADMIN acessam o rascunho.
   - `tb_revisao_cadastro`: revisão de guia ou hotel, alvo com vínculo explícito, campos propostos validados por recurso, versão-base e decisão. Não aceitar JSON arbitrário para montar SQL.
   - `tb_foto_guia` e metadados complementares nas tabelas existentes: chave do objeto, tamanho, formato, dimensões, estado, autor, capa/ordem e exclusão lógica. Preservar colunas antigas, incluindo `url`, sem armazenar URL assinada que expira como endereço definitivo.
   - `tb_upload_midia`: controle do processamento, proprietário, destino e expiração de arquivos temporários.
   - `tb_recuperacao_senha`: usuário, hash do token aleatório, expiração, uso/revogação e timestamps UTC; hash UNIQUE e índices de usuário/expiração.
4. Para registros existentes, preservar sua publicação e decisões reais. Identificar cadastros anteriores à nova revisão sem inventar aprovador, data ou eventos históricos.
5. Criar repositórios com mapeamento fixo de recursos; consultas por proprietário sempre incluem o usuário/vínculo da sessão no SQL.
6. Introduzir controle de versão nas edições: alteração sobre versão antiga retorna `409`, sem sobrescrever silenciosamente o trabalho de outra pessoa.
7. Expandir o catálogo de auditoria com eventos de solicitação, revisão, fotos e recuperação. Hotéis/quartos/guias mantêm os destinos de seu domínio; vínculos usam o domínio GESTOR e segurança de conta usa SEGURANCA/USUARIO conforme o evento.
8. Reaproveitar `src/audit/transaction.js`, `mutation.js` e `domain-audit.service.js`: sucesso crítico e alteração na mesma conexão/transação; falha de auditoria reverte a alteração. Falhas/negações são gravadas depois do rollback, em transação independente.
9. Não registrar CPF, senha, hash, token, URL assinada, link de recuperação ou corpo integral de formulários nos logs. Auditoria de textos registra somente que o campo mudou; metadados de foto limitam-se a identificadores e propriedades técnicas permitidas.
10. Revisar as consultas públicas: hoje hotéis são filtrados somente por `status = ATIVO`. Incluir a regra de publicação aprovada das novas solicitações/revisões, preservando explicitamente os cadastros legados vigentes; um rascunho nunca se torna público apenas por erro no status.

**Aceite:** migrações preservam dados e `tb_log`; gestor A não consulta nem altera o hotel B; guia A não edita o guia B; rollback auditado e concorrência testados em MySQL real.

### P2 — Recuperação de senha

1. Criar `POST /api/v1/auth/forgot-password`, validado com Zod e limitado por IP e identificador da conta. Responder `202` com a mesma mensagem para e-mail existente/inexistente e reduzir diferenças de tempo observáveis.
   Aplicar auditoria sanitizada às duas situações e tratamento externo uniforme se a auditoria estiver indisponível, sem transformar erros ou códigos de resposta em consulta da existência da conta.
2. Para conta elegível, gerar 32 bytes aleatórios criptográficos, armazenar somente seu hash e propor expiração de 20 minutos. Revogar pedidos anteriores válidos sob bloqueio transacional do usuário.
3. Persistir o pedido e a auditoria antes de enviar e-mail. Construir o link a partir de origem HTTPS configurada e permitida, nunca do cabeçalho `Host` recebido.
4. Enviar pelo Amazon SES usando a role da EC2. O token em claro existe apenas em memória durante a geração/envio; não vai para auditoria, logs, banco ou fila genérica em texto aberto. Se o envio falhar, registrar erro operacional sanitizado e permitir nova solicitação, sem revelar existência da conta.
5. Se for necessário envio durável com retries, projetar uma outbox específica com payload criptografado e expiração curta; não colocar o token na outbox comum de auditoria. Isso será uma decisão explícita, não um armazenamento oculto de credenciais.
6. Substituir `/forgot-password` por formulário funcional e criar `/reset-password`. Com HashRouter, o link pode usar `/#/reset-password?token=...`; ler o token em memória e removê-lo imediatamente do histórico. A página não carrega analytics ou recursos de terceiros e usa política de referência `no-referrer`.
7. Criar `POST /api/v1/auth/reset-password` com token, nova senha e confirmação. Aplicar a política existente de senha, sem permitir senha maior que o limite efetivo do bcrypt.
8. Na mesma transação: bloquear usuário/pedido, validar token não expirado/não consumido e conta elegível, atualizar hash da senha, incrementar `token_version`, consumir/revogar todos os pedidos válidos e registrar sucesso sanitizado. Duas tentativas simultâneas não podem usar o mesmo token.
9. Não reativar conta bloqueada, não autenticar automaticamente após reset e orientar novo login. Notificar a alteração por e-mail sem senha ou token.
10. No Android, oferecer o pedido no app e permitir concluir pelo navegador HTTPS. Retornar ao app para login; App Links com domínio verificado ficam como evolução posterior, sem bloquear a entrega.

**Aceite:** e-mail real recebido em homologação; token expirado/reutilizado recusado; apenas uma redefinição concorrente vence; senha antiga e JWTs anteriores deixam de funcionar; logs não expõem segredos. A proposta segue as proteções de [recuperação de senha da OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

### P3 — Fotos para guia, hotel e quarto

1. Criar bucket S3 privado por ambiente, com Block Public Access, criptografia e política da role restrita aos prefixos necessários. Não distribuir chaves AWS ao frontend.
2. Para a primeira versão, usar upload multipart pelo backend com limite de corpo no Nginx e na aplicação. Isso concentra a validação e dispensa upload direto/S3 CORS nesta entrega. Avaliar upload pré-assinado depois, se o volume justificar.
3. Criar endpoints explícitos por recurso, como `POST /hoteis/:id/fotos`, `POST /quartos/:id/fotos` e `POST /guias/me/fotos`, com GET/PATCH/DELETE correspondentes. ADMIN recebe rotas explícitas para guia por ID. Não receber nome de tabela ou chave S3 arbitrária como destino.
4. Autorizar antes de consumir o arquivo e revalidar antes de vincular: guia próprio, hotel com vínculo ativo, ADMIN ou solicitante do rascunho pelas rotas específicas. Revogação do vínculo durante o processamento impede a publicação.
5. Aceitar apenas formatos permitidos; conferir assinatura, decodificação real, tamanho e limite de pixels. Reprocessar a imagem, remover EXIF/localização e gerar miniatura/versão de exibição. Recusar SVG, executáveis, arquivos corrompidos e conteúdo disfarçado. Gerar nomes aleatórios, sem CPF ou nome original no caminho.
6. Manter arquivos temporários privados. Só associar a versão processada após validação e transação com auditoria. Upload rejeitado nunca aparece no catálogo.
7. Tratar S3 e MySQL como sistemas distintos: upload preparado antes do commit pode deixar órfão se a transação falhar. Usar limpeza compensatória e tarefa periódica; remoção física vai para outbox transacional idempotente, sem apagar a auditoria. Não prometer rollback distribuído entre S3 e RDS.
8. Serializar capa e ordem pelo recurso-pai, assegurando uma única capa. Marcar exclusão lógica e auditar antes da limpeza física. Não depender de CASCADE para os registros de auditoria.
9. Entregar imagens do bucket privado por URLs de leitura com validade curta, emitidas somente após checar publicação/propriedade. Não persistir essas URLs. Uma URL já emitida pode funcionar até expirar; definir TTL inicial de 5 minutos e usar proxy autenticado se revogação imediata for requisito.
10. Criar componente acessível: selecionar, pré-visualizar, acompanhar progresso, tentar novamente, ordenar, escolher capa, legendar e remover. Manter alterações sem envio visíveis ao usuário e pedir confirmação ao sair.
11. Atualizar cartões e detalhes do catálogo com capa, galeria, texto alternativo e fallback. Após cadastro/alteração aprovada, invalidar o cache do catálogo na mesma sessão.

**Aceite:** mesma galeria no site e Android; proprietário correto em todos os endpoints; arquivo inválido recusado; nenhuma imagem pendente acessível ao visitante; rollback não deixa foto publicada; limpeza de órfãos/replay testados. A validação proposta segue [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), e o acesso temporário privado usa [URLs pré-assinadas do S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).

### P4 — Área do guia

1. Substituir `/guia/*` por layout protegido para GUIA e caminhos administrativos próprios para ADMIN.
2. Disponibilizar **Resumo**, **Meu cadastro**, **Fotos**, **Situação da aprovação** e **Segurança da conta**. Mostrar pendências, decisão, campos a corrigir e ação de reenviar.
3. Criar `GET/PATCH /api/v1/guias/me` para acesso próprio, incluindo ficha pendente/inativa sem depender do catálogo público. Resolver o ID pelo usuário autenticado; não aceitar outro `id_usuario` no corpo.
4. Reaproveitar o cadastro público existente. Para usuários já cadastrados, criar fluxo autenticado de solicitação de habilitação, sem duplicar CPF/e-mail ou trocar perfil silenciosamente.
5. Formulário profissional: apresentação, especialidade, região de atuação, serviços, contatos autorizados, diária e fotos. Separar esses dados dos dados pessoais da conta.
6. Salvar revisão, mostrar prévia e solicitar publicação; permitir corrigir e reenviar reprovação com nova versão. Manter a versão pública aprovada enquanto a revisão aguarda decisão.
7. Guias EXTERNOS sem `id_usuario` continuam sob gestão de ADMIN. Vinculação futura a uma conta exige validação administrativa, sem reivindicação automática de uma ficha pelo nome/e-mail.

**Aceite:** o guia entra, encontra sua área, completa/edita cadastro e fotos, acompanha aprovação e não altera dados administrativos ou de outro guia. ADMIN vê e edita a mesma ficha com trilha de auditoria.

### P5 — Área da hospedagem e dos gestores

1. Criar entrada **Cadastrar minha hospedagem** e formulário em etapas: responsável/solicitação, hotel, endereço, comodidades e horários, tipos de quarto, fotos e revisão final.
2. Exigir conta própria para salvar rascunho. Tratar CNPJ conforme a regra já existente e a decisão de P0; não inventar documentos nem obrigar cadastro de nova identidade para usuário existente.
3. Criar endpoints de solicitações próprias: `POST/GET /api/v1/solicitacoes-hospedagem`, `GET/PATCH /:id` e `POST /:id/enviar`. O backend força solicitante, hotel inativo e estado inicial; não aceita `APROVADA`, perfil ou vínculo enviados pelo navegador.
4. Criar `GET /api/v1/minhas-hospedagens` e consultas de quartos próprios para listar recursos administráveis, inclusive não publicados. Reutilizar a autorização por `tb_admin_hotel`, evitando usar a listagem pública como painel de gestão.
5. Substituir `/hotel/*` por painel com seleção da hospedagem, **Resumo**, **Dados**, **Endereço**, **Quartos**, **Fotos** e **Situação da publicação**. Um gestor pode administrar vários hotéis se tiver vínculos ativos.
6. Formulário de quarto: nome/tipo, descrição, capacidade, camas, tamanho, diária, quantidade, situação e fotos. Usar `id_tipo_quarto` na edição e impedir transferência de quarto entre hotéis pelo formulário.
7. Salvar hotel/endereço/quartos relacionados e eventos na mesma transação quando enviados como unidade. Usar rascunhos e chave de idempotência para evitar duplicidade em reenvios da rede móvel.
8. Na aprovação inicial, ativar o hotel, criar vínculo do gestor, atualizar perfil quando aplicável e invalidar a versão de sessão em uma transação auditada. Orientar novo login para refletir o perfil.
9. Remover vínculo por decisão administrativa deve bloquear novas leituras/edições imediatamente na API. Somente ADMIN gerencia gestores, rede, bloqueios e aprovação.

**Aceite:** todo cadastro de hotel/endereço/quartos/fotos pode ser concluído sem Swagger; visitante só vê publicação aprovada; gestor acessa somente hotéis vinculados; ADMIN pode corrigir e administrar todos os recursos.

### P6 — Administração, revisão e navegação

1. Criar `/app/admin/cadastros`, `/app/admin/guias` e `/app/admin/hospedagens`, com filtros por estado, responsável e período e paginação no servidor.
2. Mostrar conteúdo proposto e versão vigente, fotos e campos modificados; permitir aprovar, reprovar com motivo ou salvar correção administrativa. Decisões usam versão/bloqueio de linha para impedir aprovação de revisão já substituída.
3. Na aprovação, publicar dados e referências de fotos na mesma transação com auditoria. Identificar ADMIN como autor real da correção; não atribuir a alteração ao proprietário.
4. Exibir motivo pertinente somente ao titular e ADMIN. Não colocar dados pessoais no motivo auditado nem expor solicitações pendentes no catálogo.
5. Disponibilizar atalhos por perfil em **Perfil** e no menu apropriado. Preservar acesso ao catálogo geral e validar destinos de retorno do login por allowlist interna para impedir redirecionamento externo.
6. Garantir estados de carregamento, vazio, erro, expiração de sessão e acesso negado, além de foco, teclado e layout responsivo. No Android, validar botão Voltar, teclado virtual e seleção de foto pela galeria.

**Aceite:** a equipe cadastra e aprova todos os recursos pelo frontend; perfis recebem somente seus acessos; publicação e catálogo atualizam sem novo login quando o perfil não muda.

### P7 — Validação, publicação e entrega

1. Unitários: schemas, matriz de acesso, campos protegidos, limites de imagem, sanitização, expiração de recuperação e estados de revisão.
2. MySQL: commit/rollback com auditoria, exclusão lógica, capa única, concorrência, idempotência, token de uso único, revisão substituída e revogação de vínculo.
3. API/segurança: anônimo/CLIENTE/GUIA/GESTOR/ADMIN; ID de terceiro; tentativa de autopromoção; arquivo adulterado; token expirado; não enumeração de e-mail; limitação de tentativas e ausência de segredos nos logs.
4. Playwright: cadastro completo, correção/reenvio, aprovação, edição por proprietário/ADMIN, upload/reordenação/remoção, endereço, conflitos, estados de erro e recuperação com caixa de e-mail controlada em homologação.
5. Android físico: login por perfil, navegação/Voltar, escolha de imagem e reconexão, cadastro com teclado móvel, atualização do catálogo, pedido de recuperação e retorno ao login.
6. Reexecutar testes de auditoria/arquivo legado e suite existente; não substituir cobertura anterior por testes de telas novas.
7. Antes do RDS de produção: snapshot disponível, migração aprovada/testada e plano de retorno. Aplicar schema aditivo, backend compatível, frontend e novo APK; habilitar as áreas com flags após smoke tests.
8. Se for necessário voltar a versão, desabilitar flags e retornar a aplicação compatível, preservando novas tabelas, fotos e auditoria. Não fazer DROP ou restauração destrutiva como rollback automático.
9. Registrar evidências sem credenciais e atualizar tutorial da equipe com os botões reais. O tutorial atual de Swagger continua válido até a entrega das novas telas.

**Aceite final:** fluxos completos aprovados em homologação e smoke tests na AWS; APK atualizado instalado; nenhum teste destrutivo ou conta fictícia inserido em produção sem autorização específica; manual reproduzível entregue.

## 5. Preparação manual e configuração AWS para a execução futura

Não há ação manual necessária para **aprovar este planejamento**. Antes de executar P2/P3/P7, preparar:

| Ação | Responsável e momento | Evidência esperada |
| --- | --- | --- |
| Definir domínio/remetente e contas de homologação | Equipe, P0 | Endereços aprovados, sem credenciais no repositório |
| Validar remetente/domínio no SES em `us-east-1`; publicar os registros DNS de verificação/DKIM fornecidos | Titular do domínio/AWS, P2 | Identidade verificada e e-mail entregue |
| Verificar sandbox SES e solicitar saída se for necessário enviar para destinatários não verificados | Administrador AWS, P2 | Acesso de produção aprovado ou lista de destinatários de teste verificados |
| Criar S3 privado de homologação/produção, lifecycle dos temporários e permissões mínimas da role | Administrador AWS, P3 | Bucket sem escrita/leitura pública e testes permitidos/negados |
| Configurar variáveis do backend | Operador, P2/P3 | `APP_PUBLIC_URL`, `AWS_REGION`, `SES_FROM_EMAIL`, `MEDIA_BUCKET`, limites e TTLs validados no startup |
| Revisar CSP, tamanho máximo de upload e HTTPS no Nginx | Operador, P3 | Imagens legítimas funcionam e corpo excessivo é recusado |
| Criar snapshot RDS e autorização de migração temporária | Administrador AWS, P7 | Snapshot disponível, permissões removidas ao concluir |

O SES em sandbox só envia para destinos verificados ou simulador; sair do sandbox não elimina a necessidade de validar o remetente. Consultar [documentação oficial do SES](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). Não se presumem limites de conta, domínio ou permissões já configurados.

Na execução, os comandos exatos de IAM/S3/SES/migração serão preparados com os nomes reais aprovados e sem segredos no chat. Não conceder `AdministratorAccess` nem abrir o RDS à internet para essas funcionalidades.

## 6. Divisão sugerida entre integrantes

| Frente | Responsabilidade | Integração necessária |
| --- | --- | --- |
| Backend/banco | Permissões, solicitações/revisões, recuperação, auditoria e migrações | Definir contratos primeiro |
| Frontend guia | Área profissional, cadastro/edição e situação da aprovação | Componentes comuns de foto/formulário |
| Frontend hospedagem/ADMIN | Hotel/endereço/quartos, vínculos e fila de revisão | Mesmos contratos de publicação |
| Infra/mobile/qualidade | SES/S3, homologação, APK, testes integrados e evidências | Fluxos completos após integração |

A equipe pode acumular frentes conforme disponibilidade. Reservar revisão cruzada das permissões, reset de senha e transações antes de integrar mudanças à `main`.
