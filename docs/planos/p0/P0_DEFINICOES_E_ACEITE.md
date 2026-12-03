# P0 — Definições dos cadastros e das áreas profissionais

Data: 01/12/2026. Escopo: contratos e preparação local; sem funcionalidades P1–P7 implantadas.

## Decisões confirmadas

- O responsável confirmou **um perfil profissional por conta nesta entrega**: GUIA ou GESTOR_HOSPEDAGEM. ADMIN mantém seu perfil. Não há múltiplos perfis nem troca automática de contas existentes.
- O responsável informou que **a equipe não possui domínio próprio nem remetente definido**. Não comprar domínio nem provisionar e-mail por suposição. A configuração de envio real depende dessa definição em P2.
- Hotéis, quartos e guias de apresentação serão cadastrados pelos integrantes. A preparação local não popula o RDS de produção.

## 1. Campos e validações

Rascunhos aceitam preenchimento parcial. **Enviar para aprovação** exige os campos de publicação abaixo. A validação é repetida no servidor, inclusive quando a chamada vem de Swagger ou Android.

### Identidade e acesso

| Campo | Regra |
| --- | --- |
| Nome da conta | Obrigatório, 1–120 caracteres |
| E-mail de acesso | Obrigatório, válido, até 190 caracteres, normalizado e único |
| CPF | Obrigatório no cadastro de identidade; usar o validador existente. Privado e ausente dos DTOs de catálogo e da auditoria |
| Senha | Política existente: mínimo 10 caracteres, máximo 72 bytes UTF-8; nunca retorna em resposta |
| Telefone/data de nascimento | Opcionais; privados na conta |
| Perfil/status da conta | Definidos pelo servidor/ADMIN; ausentes dos corpos de autosserviço |

Editar a ficha profissional não altera e-mail de login, CPF, senha ou titularidade. Mudança de identidade/e-mail de acesso exige fluxo próprio futuro; não será embutida no PATCH da ficha.

### Guia: obrigatório ao enviar para publicação

| Campo | Regra de publicação |
| --- | --- |
| Nome profissional | 1–120 caracteres |
| Descrição | 1–20.000 caracteres |
| Especialidade e área de atuação | 1–150 caracteres cada |
| Serviços oferecidos | 1–20.000 caracteres |
| Diária | Opcional; número finito, não negativo, até 9.999.999.999,99; `null` significa não informada |
| E-mail/telefone profissionais | Opcionais; 190/20 caracteres. Divulgação desativada por padrão, com opção explícita por campo |
| Fotos | Pelo menos uma processada e aprovada para a primeira publicação; uma capa |

O vínculo `id_usuario` vem da sessão. `tipo_guia`, aprovação e bloqueio são administrativos. Guia EXTERNO sem conta só é mantido por ADMIN; não pode ser reivindicado por nome ou e-mail.

### Hotel/hospedagem: obrigatório ao enviar para publicação

| Campo | Regra de publicação |
| --- | --- |
| Nome | 1–150 caracteres |
| Descrição | 1–20.000 caracteres |
| Categoria | HOTEL, POUSADA, RESORT, APART_HOTEL, HOSTEL ou OUTRO |
| Classificação | Opcional; inteiro 1–5 ou `null`; informação do cadastro, sem afirmar certificação externa |
| Comodidades | Lista de até 100 textos de 1–80 caracteres; pode estar vazia |
| Check-in e checkout | Obrigatórios em HH:mm; não comparar os horários como intervalo de reserva |
| Contatos profissionais | E-mail e telefone opcionais; publicação somente por opção explícita, padrão privado |
| Endereço | Rua, número, cidade, UF, CEP e país obrigatórios; complemento/bairro opcionais |
| Coordenadas | Opcionais; latitude −90 a 90, longitude −180 a 180; não calcular localização fictícia |
| Fotos | Pelo menos uma processada e aprovada, com uma capa |
| Quartos | Pelo menos um tipo completo e com foto para a primeira publicação |

Endereço: rua até 150 caracteres; número até 15; complemento até 80; bairro/cidade até 100; UF deve ser uma das 27 siglas brasileiras; CEP com 8 dígitos. Esta entrega atende endereços do Brasil (`pais = BR`). Não haverá consulta externa obrigatória de CEP ou mapas em P0/P1.

O endereço comercial é público. Não confundi-lo com endereço residencial da conta. CNPJ permanece opcional conforme o vínculo atual; se informado, deve passar no validador existente. CPF/CNPJ não integram o catálogo ou o diff de auditoria. Rede, titularidade, vínculo e bloqueio não são editáveis pelo gestor.

### Tipo de quarto: obrigatório ao enviar para publicação

| Campo | Regra |
| --- | --- |
| Nome/tipo | 1–120 / 1–80 caracteres |
| Descrição | 1–20.000 caracteres |
| Capacidade | Inteiro de 1 a 500 |
| Quantidade de camas | Opcional; inteiro de 1 a 500 |
| Área | Opcional; número positivo até 99.999,99 m² |
| Diária | Obrigatória, número finito não negativo, até 9.999.999.999,99 |
| Quantidade disponível | Obrigatória; inteiro 0–65.535 |
| Situação operacional | DISPONIVEL, INDISPONIVEL ou MANUTENCAO; não equivale a aprovação editorial |
| Fotos | Pelo menos uma processada/aprovada e uma capa |

IDs são strings de inteiros positivos de até 64 bits, preservando a precisão no JavaScript. Valores monetários entram como números com até duas casas decimais e retornam como strings decimais normalizadas. Quantidade disponível é um total cadastral; não representa disponibilidade por período.

## 2. Campos públicos e privados

| Grupo | Visitante | Titular/gestor autorizado | ADMIN |
| --- | --- | --- | --- |
| Apresentação, preço, endereço comercial e fotos publicadas | Sim | Sim | Sim |
| Contatos profissionais | Somente quando habilitados para publicação | Sim | Sim |
| Rascunho, revisão, motivo de reprovação | Não | Somente próprios | Sim |
| CPF/CNPJ, senha/hash, token e documentos privados | Nunca no catálogo | Não retornam nos DTOs profissionais | Não retornam nos DTOs profissionais |
| Perfil, vínculo e situação administrativa | Não | Leitura pertinente, sem edição livre | Gestão por rotas específicas |

O retorno público é um DTO explícito, não `SELECT *`/spread de entidade. Apenas dados revisados serão expostos. Metadados EXIF e localização incorporada às imagens serão removidos; legendas e nomes de arquivos não devem conter documentos pessoais.

## 3. Matriz de autorização

| Operação | Visitante/CLIENTE | GUIA | GESTOR_HOSPEDAGEM | ADMIN |
| --- | --- | --- | --- | --- |
| Catálogo publicado | Consulta | Consulta | Consulta | Consulta; administração em rotas próprias |
| Área do guia | Não | Somente ficha vinculada | Não | Gestão por ID em área ADMIN |
| Área de hospedagem | Não | Não | Somente vínculos ativos | Todas |
| Criar/editar solicitação de hotel | CLIENTE autenticado: somente própria | Negado nesta entrega | Própria; não dá vínculo a outro hotel | Sim |
| Editar ficha/fotos | Não | Próprias | Hotéis/quartos vinculados | Todos |
| Aprovar, bloquear, vincular ou retirar gestor | Não | Não | Não | Sim |
| Recuperar senha | Por e-mail da própria conta | Igual | Igual | Igual |

Uma conta CLIENTE pode pedir habilitação profissional. A alteração para GUIA ou GESTOR é explícita, confirmada pelo titular e aprovada por ADMIN; mantém ID/histórico e incrementa `token_version`. Conta já GUIA não vira GESTOR automaticamente, nem o inverso. O novo cadastro público de guia continua com o perfil GUIA e publicação pendente, sem qualquer possibilidade de escolher ADMIN.

Um CLIENTE acompanha seu rascunho de hospedagem pelas rotas de solicitação. O acesso operacional só nasce na aprovação transacional do hotel + vínculo + perfil. Um gestor pode ter vários vínculos; a autorização sempre consulta o banco, incluindo conta ativa. Revogar vínculo bloqueia operações seguintes, mesmo com JWT ainda válido.

Retorno: 401 para sessão ausente/inválida; 403 para área/perfil proibido; 404 para recurso privado de terceiro, evitando confirmar sua existência. A mesma regra se aplica a fotos, miniaturas e objetos temporários.

## 4. Estados e publicação

```mermaid
stateDiagram-v2
  [*] --> RASCUNHO
  RASCUNHO --> ENVIADA: titular envia cadastro completo
  ENVIADA --> EM_ANALISE: ADMIN inicia análise
  EM_ANALISE --> APROVADA: ADMIN aprova versão exata
  EM_ANALISE --> REPROVADA: ADMIN informa motivo
  REPROVADA --> RASCUNHO: titular abre nova versão
```

- Apenas RASCUNHO é editável. ENVIADA/EM_ANALISE são imutáveis para o titular. Correção de uma reprovação gera nova versão, preservando decisão e dados submetidos anteriores.
- Cada aprovação referencia uma versão exata; formulário antigo recebe 409. Decisão repetida com outra operação também recebe 409; replay com a mesma chave de idempotência recupera o resultado original após nova verificação de autorização.
- Habilitação de uma conta CLIENTE já existente como GUIA é um pedido separado com estados ENVIADA/APROVADA/REPROVADA, sem confundir habilitação da conta com publicação da ficha.
- Guia existente mantém `PENDENTE/APROVADO/REPROVADO` como compatibilidade; o fluxo de revisão detalhado é separado da aprovação inicial. Não converter automaticamente PENDENTE em RASCUNHO e apagar o envio já realizado.
- Hotel novo nasce INATIVO, e quarto novo não é publicado antes da revisão. Publicação exige aprovação vigente, situação operacional permitida e hotel-pai publicado/ativo. Conta do profissional bloqueada retira a disponibilidade pública de seu serviço; hotéis ficam sob decisão administrativa quando houver outros gestores ativos.
- Bloqueio/desativação não é decisão editorial. Reativar a conta não aprova cadastro pendente e não remove bloqueio do recurso.
- Cadastros legados publicados permanecem visíveis com marcador de vigência anterior à nova política. Não inventar foto, aprovação, aprovador ou data. As exigências novas valem para novos envios; atualização imediata de preço não força migração fictícia do histórico.

### Alteração imediata ou revisão

| Alteração | Tratamento |
| --- | --- |
| Nome profissional, descrição, especialidade, serviços e contatos públicos | Nova revisão; versão pública anterior continua até a aprovação |
| Nome/categoria/classificação, endereço, comodidades e horários do hotel | Nova revisão |
| Nome/tipo, descrição, capacidade, camas e área do quarto | Nova revisão do quarto |
| Adição/substituição de foto, legenda, capa ou ordem pública | Nova revisão; arquivo novo fica privado até a aprovação |
| Diária e quantidade disponível | Imediata, auditada, somente por titular autorizado; sem publicar rascunhos |
| Retirar foto publicada ou suspender divulgação de contato | Imediata por proteção de dados; auditar, recalcular capa e usar fallback se necessário |
| Colocar quarto indisponível/manutenção | Imediata; voltar a DISPONIVEL não ultrapassa aprovação/bloqueio |
| Titularidade, vínculo, perfil, bloqueio, aprovação | Somente ADMIN, por ação explícita auditada |

ADMIN usa os mesmos contratos e pode aprovar uma correção que realizou; são duas ações explícitas com autoria real, sem exigir dois administradores para a apresentação acadêmica. Rotas antigas de PATCH/POST serão ajustadas em P1/P4–P6 para não contornar a política de revisão.

## 5. Fotos e recuperação: limites fechados para implementação

- Máximo de **10 fotos ativas por guia, hotel ou tipo de quarto**, contando novas fotos de revisões; 5 MiB (5.242.880 bytes) por arquivo; JPEG/PNG/WebP, sem SVG/GIF/PDF.
- Até 25 milhões de pixels, dimensões mínimas de 320×240 (ou 240×320); decodificar, reprocessar e remover metadados. Criar versão de exibição com lado maior até 1.920 px e miniatura até 480 px, sem ampliar original.
- Uma capa por recurso quando houver fotos; ordem 0–9. Legenda até 150 caracteres. Arquivo rejeitado/pendente nunca aparece publicamente.
- S3 privado, objetos com nomes aleatórios e segregação por ambiente. URLs de leitura duram até 5 minutos e não entram no banco ou na auditoria. Isso permite acesso até a expiração a uma URL já emitida após a remoção; revogação imediata exigiria proxy autenticado.
- Remoção física por outbox de limpeza após a transação; não há transação distribuída S3/MySQL. Preservar a auditoria e limpar órfãos com tarefa idempotente.
- Recuperação: token aleatório de 32 bytes, uso único, expiração em 20 minutos; apenas hash no armazenamento privado. Resposta genérica 202, nova senha pela política existente, sem login automático e com revogação das sessões anteriores.
- Rate limit inicial de recuperação: 5 pedidos por IP/15 min e 3 por identificador de conta/hora; reset: 10 tentativas por IP/15 min, sem consumir token em tentativa inválida. Identificador de limitação deve ser HMAC do e-mail normalizado, sem e-mail cru no log. Os limites são ajustáveis em homologação e não substituem o rate limit de login.
- Em P2, validar o IP real com o número exato de proxies confiáveis da implantação; não confiar livremente no cabeçalho X-Forwarded-For enviado pela internet.
- Formulário de recuperação não recebe CPF. Link de reset não é retornado na API nem exibido no Swagger/log. Conta bloqueada não é reativada por reset.

Esses limites são a especificação de P0; só passam a ser aplicados quando os serviços correspondentes forem implementados.

## 6. Contratos e compatibilidade

- [OpenAPI de planejamento](contratos.openapi.json): operações, schemas, erros, propriedade e autenticação. Destino reservado `.invalid`, sem chamada para AWS. A API em produção continua descrita por `src/docs/openapi.yaml`.
- [Tipos TypeScript](../../../frontend/src/api/contracts/professional-p0.ts): gerados do OpenAPI para não divergir. São DTOs de planejamento, sem importação pelo cliente HTTP/telas atuais.
- Envelope de sucesso: `{ "data": ... }`. Erro: `{ "error": { "code": "...", "message": "..." } }`. Limite/paginação: `limit` 1–50, `offset` 0–1.000.000 e `hasMore`; datas ISO UTC.
- Mutação de recurso existente exige `versao_esperada`. Recurso alterado desde a leitura retorna 409. POSTs de criação/envio/decisão exigem `Idempotency-Key` UUID, escopada ao autor + operação + conteúdo; reutilização com conteúdo diferente retorna 409.
- UUID de operação não substitui IDs numéricos das entidades ou `event_id` da auditoria. Eventos da mesma operação compartilham `operation_id`, com UUID próprio para cada evento.
- Declarar `/guias/me` antes de `/guias/:id` na implementação. Respostas de perfil/solicitação/foto privada nunca usam cache público.
- Cliente HTTP atual força JSON em qualquer body; P3 deve reconhecer FormData e deixar o navegador definir o boundary. Não alterar esse cliente durante P0.

## 7. Desenho aditivo de dados para P1

| Estrutura | Contrato de persistência |
| --- | --- |
| `tb_solicitacao_hospedagem` | Solicitante, hotel em rascunho, estado, versão, timestamps UTC; uma solicitação inicial por hotel |
| `tb_solicitacao_perfil` | Pedido explícito de CLIENTE para GUIA, confirmação do titular, estado/versão e decisão de ADMIN. Habilitação como gestor acompanha a solicitação do hotel; sem múltiplos perfis |
| `tb_revisao_cadastro` | Alvo HOTEL/GUIA/QUARTO, versão-base e proposta, estado e decisão; referências explícitas e CHECK de um único alvo; campos permitidos por recurso |
| `tb_foto_guia` | Vínculo da ficha e propriedades de foto, equivalente às tabelas setoriais existentes |
| Tabelas de fotos existentes | Preservar `url` e demais colunas; adicionar chave privada, estado, versão, metadados técnicos e exclusão lógica; não gravar URLs assinadas temporárias |
| `tb_upload_midia` / outbox de limpeza | Controle de upload/expiração e limpeza idempotente; não recebe senha/token de recuperação |
| `tb_recuperacao_senha` | Hash UNIQUE, usuário, validade/consumo/revogação e UTC; segredo fora de auditoria/diff |
| Tabelas de negócio atuais | Versão para concorrência e marcação explícita de publicação/compatibilidade do legado; `tb_admin_hotel` continua representando a autorização do gestor |

Sucesso crítico, mudança e auditoria compartilham transação. Falhas/negações são gravadas após rollback. As allowlists do catálogo de eventos precisam ser expandidas explicitamente; novos campos HTTP nunca geram nomes de tabela/coluna.

Novos eventos previstos: CADASTRO_ENVIO, CADASTRO_ANALISE, CADASTRO_APROVACAO, CADASTRO_REPROVACAO, REVISAO_ABERTA, FOTO_ADICIONADA, FOTO_RETIRADA e CONTATO_PUBLICO_ALTERADO, com prefixo por HOTEL/QUARTO/GUIA; solicitação inicial registra o ID do hotel em rascunho. Segurança: RECUPERACAO_SOLICITADA, RECUPERACAO_RECUSADA e SENHA_RECUPERADA. Os nomes finais e destinos serão versionados no catálogo em P1, antes de permitir sua gravação.

## 8. Homologação e intervenções

A homologação local usa projeto Docker, rede e volume exclusivos, sem credenciais da AWS e sem apontar para RDS. Ver [guia operacional](HOMOLOGACAO.md). Nesta fase ela executa a versão atual para validar isolamento e infraestrutura; novas APIs são contratos futuros e devem continuar ausentes.

**Intervenção do responsável agora: nenhuma configuração AWS ou permissão de produção é necessária para P0.** A decisão de perfil foi respondida e registrada. Não há pedido de senha, token ou CPF no chat.

Pendências antes do envio real de e-mail em P2:

1. Escolher domínio/remetente ou indicar um endereço existente controlado pela equipe para validação de remetente de teste no SES. O endereço precisa ser fornecido antes de solicitar sua verificação.
2. O titular acessar a mensagem de verificação e confirmar a identidade. Se houver domínio, publicar os registros DNS indicados pelo SES.
3. Para destinatários não verificados, solicitar acesso de produção SES; em sandbox, usar apenas destinatários de teste verificados. Não há garantia de aprovação ou envio sem essas ações.

S3/IAM e migração no RDS serão tratados em P3/P7, com comandos reais e autorização quando necessários. Nenhum serviço pago novo será provisionado nesta P0.

## 9. Critérios de aceite da P0

| Critério | Evidência |
| --- | --- |
| Campos, requisitos de envio e privacidade definidos | Seções 1–2 e schemas OpenAPI |
| Perfis/propriedade e ausência de ADMIN público | Seção 3, confirmação do responsável e `x-access` dos contratos |
| Estados e tratamento de mudanças definidos | Seção 4 e enumerações dos DTOs |
| Limites de fotos e recuperação definidos | Seção 5 e constraints dos contratos |
| Caso guia + gestor resolvido | Fora desta entrega por decisão explícita; sem troca automática |
| Domínio/remetente tratados | Ausência confirmada; configuração real pendente em P2 |
| Homologação isolada preparada | Compose dedicado, guia e resultado de validação |
| Contratos legíveis e coerentes | Validação OpenAPI, geração determinística e compilação TypeScript |

Esta etapa não autoriza iniciar P1 ou aplicar migrações na AWS. A conclusão informa o que foi conferido e os limites da homologação.

## Referências

- [OpenAPI 3.0.3](https://spec.openapis.org/oas/v3.0.3.html): formato dos contratos; mesma família de especificação usada pelo projeto.
- [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): negar por padrão e verificar autorização em cada requisição.
- [SES: saída do sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html): remetente e restrições de destinatários.
