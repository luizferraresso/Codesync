# Tutorial da equipe: cadastrar hotéis, quartos e guias no HospedJa

Este guia descreve os recursos disponíveis em **02/12/2026**. Os integrantes devem combinar previamente quais estabelecimentos, quartos e guias irão cadastrar, para evitar duplicações.

> **Atualização de 02/12/2026:** o cadastro completo de hospedagens, quartos, guias e fotos passou a ser feito **pelas telas do site e do Android**, com aprovação pela tela **Administração de cadastros**. Siga a seção **0** abaixo. As seções 2 a 8 (Swagger) continuam válidas como alternativa técnica.

## 0. Fluxo recomendado pelas telas

### Hospedagem (qualquer integrante com conta de cliente)

1. Entre no site com sua conta e abra **Perfil → Cadastrar minha hospedagem → Cadastrar minha hospedagem**.
2. **1. Dados da hospedagem:** nome, descrição, categoria, comodidades (uma por linha) e horários de check-in/checkout. Clique em **Salvar dados e continuar**. O rascunho fica salvo e pode ser retomado depois em **Perfil → Área da hospedagem → Minhas solicitações**.
3. **2. Endereço:** comece pelo **CEP** (digitado ou colado, com ou sem hífen). Na versão em revisão (`feat/cep-endereco-e-ux`, ainda não publicada), rua, bairro, cidade e UF são preenchidos automaticamente pelo ViaCEP. Confira os dados, informe **número** e complemento e clique em **Salvar endereço e continuar**. Se o CEP não for encontrado ou o serviço estiver fora do ar, preencha à mão; nada é salvo sem o clique.
4. **3. Quartos e fotos:** **Adicionar tipo de quarto**, preencha nome, tipo, descrição, capacidade, diária e quantidade e clique em **Salvar novo quarto**. Depois clique em **Editar quarto e fotos** e envie ao menos uma foto do quarto.
5. **4. Fotos da hospedagem:** envie ao menos uma foto (JPEG, PNG ou WebP, até 5 MiB). A primeira vira capa; use **Definir capa**, **Mover antes/depois** e **Remover foto** para organizar.
6. **5. Revisar e enviar:** confira e clique em **Enviar para aprovação**. Sem foto, quarto ou campo obrigatório, a tela informa o que falta.

### Guia

1. Na tela de cadastro do site (**Criar conta**), escolha **Sou Guia** e preencha o formulário.
2. Entre com a conta de guia e abra **Perfil → Área do guia**. Complete **Meu cadastro**, envie ao menos uma foto em **Fotos** e use **Situação da aprovação → Enviar para aprovação**.

### Aprovação (ADMIN)

1. **Perfil → Administração de cadastros**. Filtre por tipo e situação (padrão: enviados para aprovação).
2. Abra o cadastro, confira **Dados**, **Endereço**, **Quartos** e **Fotos**. O ADMIN pode corrigir dados e fotos.
3. Em **Aprovar ou reprovar**, clique em **Aprovar cadastro** (publica no catálogo) ou escreva o motivo e clique em **Reprovar cadastro** (o titular corrige e reenvia).
4. Ao aprovar a hospedagem de um cliente, a conta dele vira **gestor da hospedagem**: ele precisa **entrar novamente** e passa a ver **Gerenciar hospedagem** em **Área da hospedagem**.

### Depois de publicado

- **Diária, quantidade e situação do quarto** mudam na hora, sem nova aprovação.
- **Nome, descrição, endereço, comodidades e fotos** devolvem o cadastro para rascunho e o retiram do catálogo até nova aprovação. Planeje essas alterações **antes** da apresentação.
- Todas as ações ficam em **Perfil → Logs de auditoria**.

### Recuperação de senha

Na tela de login, **Esqueci a senha** envia um link válido por 20 minutos. Na apresentação, o envio está liberado **somente para o e-mail verificado no Amazon SES** (modo sandbox); outros endereços recebem a mesma resposta genérica, mas a mensagem não é entregue.

**Site AWS:** https://44.201.28.10/

**Interface administrativa Swagger, no mesmo servidor:** https://44.201.28.10/api-docs/

O e-mail e a senha mencionados neste guia pertencem ao **aplicativo HospedJa**. São diferentes das credenciais usadas para entrar no console da AWS.

**Commit e PR não transferem dados do banco local para a AWS.** Para os cadastros aparecerem no site hospedado e no Android, toda a equipe deve usar os endereços AWS acima. Um cadastro feito em `localhost` permanece naquele ambiente local.

**Alternativa pelo Swagger (seções 2 a 8):** hotéis, quartos, vínculos de gestores e aprovação de guias também podem ser administrados pelos formulários **Try it out** do Swagger. Os dados aparecem no site e no aplicativo Android, pois ambos usam a mesma API AWS e o mesmo banco.

## 1. Separar contas e responsabilidades

| Atividade | Quem pode realizar |
| --- | --- |
| Criar hotel | ADMIN |
| Editar dados de hotel | ADMIN ou gestor com vínculo ativo; alguns campos são exclusivos de ADMIN |
| Criar/editar quarto | ADMIN ou gestor com vínculo ativo ao hotel correspondente |
| Cadastrar-se como guia pelo site | Próprio interessado, usando seus dados e uma identidade ainda não cadastrada |
| Criar ficha de guia pela administração | ADMIN |
| Aprovar/reprovar guia | ADMIN |
| Visualizar catálogo público | Visitante ou usuário autenticado |

Cada integrante deve utilizar sua própria conta. Cadastrar-se como cliente pelo site **não concede perfil ADMIN**. Para os responsáveis por criar hotéis, o operador da equipe deve providenciar contas ADMIN próprias antes de iniciar.

O operador pode criar uma nova conta ADMIN pelo Session Manager da EC2, com o comando:

```bash
sudo docker exec -it hospedja-api node src/cli/bootstrap-admin.js
```

Cada administrador informa seus próprios dados diretamente no terminal. Se a pessoa já possui conta, não deve criar outra identidade com o mesmo CPF: o operador deve seguir a opção de promoção auditada de conta existente do [guia de validação](auditoria/GUIA_VALIDACAO.md). Não há botão público para autopromoção de perfil.

Uma alternativa de divisão de trabalho é o ADMIN criar o hotel e vincular um GESTOR_HOSPEDAGEM; esse gestor cadastra os quartos do próprio hotel. O vínculo está explicado no item 8.

## 2. Entrar na interface administrativa do Swagger

O login feito no site ou no Android **não autoriza automaticamente o Swagger**. Faça esta preparação na própria página administrativa:

1. Abra **https://44.201.28.10/api-docs/**.
2. Em **Servers**, mantenha o servidor da própria página, identificado como **Mesmo host do Swagger** (`/`). Não escolha `http://localhost:3000` para cadastrar na AWS.
3. Na seção **Autenticação**, abra **POST `/api/v1/auth/login`**.
4. Clique em **Try it out**.
5. Apague o corpo de exemplo e preencha o e-mail e a senha da sua conta do HospedJa hospedado na AWS:

```json
{
  "email": "SEU_EMAIL_DA_CONTA",
  "senha": "SUA_SENHA"
}
```

6. Substitua os dois textos acima pelos seus dados e clique em **Execute**.
7. Na resposta **200**, localize **`data.token`** e copie somente seu valor, sem aspas.
8. Clique em **Authorize**, no topo da página, e cole esse valor no campo de `bearerAuth`.
9. Clique em **Authorize** e depois **Close**. Nesse campo, cole apenas o token; o Swagger adiciona `Bearer` ao cabeçalho automaticamente.
10. Para conferir o perfil, execute **GET `/api/v1/usuarios/me`**. O campo **`data.tipo_usuario`** deve ser `ADMIN` para criar hotéis.

O token é uma credencial temporária da sessão. Use-o somente no campo de autorização; não o inclua em descrições de hotéis, logs, mensagens do grupo ou prints do tutorial. Se receber 401 por expiração, repita o login e substitua a autorização.

## 3. Cadastrar o hotel

Faça primeiro o hotel, porque os quartos precisam do identificador dele.

1. Na seção **Hospedagens**, execute **GET `/api/v1/hoteis`** para verificar se o hotel já existe.
2. Abra **POST `/api/v1/hoteis`** e clique em **Try it out**.
3. Apague o exemplo automático e preencha os dados combinados pelo grupo. Este é um modelo de estrutura; substitua os textos e valores pelos dados aprovados:

```json
{
  "nome": "Nome da hospedagem definida pelo grupo",
  "descricao": "Descrição da hospedagem e das características que serão apresentadas no projeto.",
  "categoria": "HOTEL",
  "classificacao": 4,
  "comodidades": ["Wi-Fi", "Estacionamento", "Café da manhã"],
  "checkin_inicio": "14:00",
  "checkout_fim": "12:00"
}
```

4. Se houver contato autorizado para publicação, pode acrescentar `telefone` e `email`. Não são obrigatórios nesse modelo.
5. Clique em **Execute**.
6. A resposta esperada é **201**. Anote o **`data.id_hotel`** retornado e confira **`data.status = ATIVO`**.
7. Guarde o identificador do hotel numa lista de controle da equipe: nome da hospedagem, `id_hotel` e integrante responsável. Ele será utilizado no cadastro dos quartos.

Regras dos campos:

- `categoria`: `HOTEL`, `POUSADA`, `RESORT`, `APART_HOTEL`, `HOSTEL` ou `OUTRO`.
- `classificacao`: número inteiro de 1 a 5 ou `null`; não informe estrelas como texto.
- `comodidades`: lista de textos, não uma frase única no lugar do array.
- Horários: `HH:mm` ou `HH:mm:ss`.
- O ID é gerado automaticamente. Não inclua `id_hotel` no POST de criação.
- `id_rede` é opcional e deve ser omitido se o grupo não tiver uma rede existente e seu ID confirmado.
- Não adicione campos que não constam do formulário atual, como URL de imagem ou endereço completo: a API rejeita campos desconhecidos. As imagens exibidas hoje são ilustrativas.
- O hotel é criado ativo por padrão. Para mudar status depois, use a operação PATCH como ADMIN.

### Corrigir informações do hotel

Abra **PATCH `/api/v1/hoteis/{id}`**, clique em **Try it out**, informe o `id_hotel` real no parâmetro `id` e envie somente os campos a alterar:

```json
{
  "descricao": "Descrição revisada e aprovada pela equipe.",
  "classificacao": 5
}
```

O retorno esperado é **200**. O histórico da alteração fica na auditoria do domínio Hotéis.

## 4. Cadastrar os tipos de quarto do hotel

Cada registro representa um **tipo de quarto e sua quantidade disponível**, não necessariamente um quarto físico numerado.

1. Na seção **Quartos**, execute **GET `/api/v1/quartos`** para verificar cadastros já existentes.
2. Abra **POST `/api/v1/quartos`** e clique em **Try it out**.
3. Informe o ID real recebido ao cadastrar o hotel. No modelo abaixo, **substitua `COLE_O_ID_DO_HOTEL` por uma sequência numérica entre aspas**, por exemplo `"7"` se o hotel retornado tiver ID 7:

```json
{
  "id_hotel": "COLE_O_ID_DO_HOTEL",
  "nome": "Quarto casal standard",
  "tipo": "STANDARD",
  "descricao": "Descrição do quarto definida pela equipe.",
  "capacidade": 2,
  "quantidade_camas": 1,
  "tamanho_m2": 22.5,
  "valor_diaria": 250.00,
  "quantidade_disponivel": 5,
  "status": "DISPONIVEL"
}
```

4. Substitua os dados de exemplo pelos dados combinados e clique em **Execute**.
5. Espere **201** e anote o **`data.id_tipo_quarto`**.
6. Confira se **`data.id_hotel`** corresponde à hospedagem correta.
7. Repita para os demais tipos: casal, família, suíte, acessível etc., conforme o escopo do grupo.

Cuidados de preenchimento:

- `capacidade`, `quantidade_camas` e `quantidade_disponivel` são números, sem aspas.
- `valor_diaria` e `tamanho_m2` usam ponto decimal no JSON: `250.00`, não `"R$ 250,00"`.
- `quantidade_disponivel` aceita zero ou inteiro positivo; capacidade e quantidade de camas, quando informada, devem ser positivas.
- `status`: `DISPONIVEL`, `INDISPONIVEL` ou `MANUTENCAO`.
- O ID do quarto é diferente do ID do hotel. Para editar um quarto, o parâmetro da rota deve receber **`id_tipo_quarto`**.
- O cadastro de quantidade não implementa consulta de disponibilidade comercial por intervalo de datas.

### Corrigir informações do quarto

Use **PATCH `/api/v1/quartos/{id}`** com o `id_tipo_quarto` real e apenas os campos a alterar:

```json
{
  "valor_diaria": 280.00,
  "quantidade_disponivel": 4,
  "status": "DISPONIVEL"
}
```

Não envie `id_hotel` nesse PATCH: a API atual não permite transferir o quarto para outra hospedagem por essa operação.

## 5. Cadastrar um guia pelo formulário do site

Use este caminho quando o guia também precisa de uma conta própria para entrar no aplicativo.

1. Abra **https://44.201.28.10/#/register/guia**.
2. Preencha nome, e-mail, **CPF válido do próprio titular**, senha e confirmação. Preencha os contatos e informações profissionais apresentados pelo formulário.
3. Informe especialidade, área de atuação, descrição e serviços oferecidos conforme o perfil que a equipe vai apresentar.
4. Envie o cadastro e aguarde a confirmação de que a aprovação está pendente.
5. O sistema cria a conta com perfil **GUIA** e a ficha como **INTERNO / PENDENTE / ATIVO**. O usuário não escolhe ADMIN nem aprova a própria ficha.
6. O guia pode entrar com sua conta, mas sua ficha só aparece no catálogo público após a aprovação administrativa.

A senha deve ter pelo menos 10 caracteres e no máximo 72 bytes UTF-8. E-mail e CPF são únicos; não cadastre novamente uma identidade que já existe. Se a pessoa já é CLIENTE ou já possui outro cadastro, peça ao operador da equipe para avaliar a conta existente antes de criar outra ficha.

O formulário público atual não associa o guia a um hotel. Essa associação não é necessária para aparecer no catálogo global; não tente editar `id_hotel`, `id_usuario` ou `tipo_guia` por campos extras do formulário.

## 6. Aprovar o guia e publicar no catálogo

1. Entre no Swagger como **ADMIN**, conforme o item 2.
2. Na seção **Administração**, execute **GET `/api/v1/admin/guias/pendentes`**.
3. Identifique a ficha correta pelo nome/e-mail do cadastro e anote **`id_guia`**. Não confunda esse número com `id_usuario`.
4. Para conferir a ficha completa, use **GET `/api/v1/admin/guias/{id}`** com esse `id_guia`.
5. Se o cadastro estiver correto, abra **PATCH `/api/v1/admin/guias/{id}/aprovar`**.
6. Clique em **Try it out**, preencha o `id_guia` no parâmetro `id` e clique em **Execute**. Essa operação não exige corpo JSON.
7. Confira o retorno **200** e **`status_aprovacao = APROVADO`**.
8. Para complementar informações como diária, use **PATCH `/api/v1/guias/{id}`**:

```json
{
  "valor_diaria": 180.00,
  "especialidade": "Especialidade definida pela equipe",
  "area_atuacao": "Região atendida",
  "status": "ATIVO"
}
```

Se for necessário reprovar uma ficha ainda pendente, use **PATCH `/api/v1/admin/guias/{id}/reprovar`** com uma justificativa de 10 a 500 caracteres em `motivo_reprovacao`. A justificativa deve ser pertinente, sem CPF, senha, token ou conteúdo de mensagens. Não reprove por engano: uma ficha já decidida retorna **409** ao tentar repetir a decisão.

## 7. Alternativa: ficha de guia externo, sem conta de acesso

Quando o grupo precisa cadastrar somente uma ficha de serviço de um guia externo, o ADMIN pode usar **POST `/api/v1/guias`**. Não utilize este caminho para duplicar um guia já cadastrado pelo formulário público.

```json
{
  "nome": "Nome do guia definido pela equipe",
  "tipo_guia": "EXTERNO",
  "descricao": "Apresentação profissional aprovada para o projeto.",
  "especialidade": "Turismo cultural",
  "area_atuacao": "Região atendida",
  "servicos_oferecidos": "Descrição dos serviços oferecidos.",
  "valor_diaria": 180.00,
  "status_aprovacao": "PENDENTE",
  "status": "ATIVO"
}
```

Substitua os exemplos, execute, guarde o **`id_guia`** retornado e siga o processo de aprovação do item 6. Um guia `EXTERNO` **não possui usuário vinculado** e não ganha login com esse cadastro. Não informe `id_usuario` nesse caso.

Se for necessário associá-lo a um hotel já existente, `id_hotel` pode ser informado no POST com o ID real entre aspas. Não invente IDs. Para fichas internas com conta, prefira o fluxo público; a criação administrativa de `INTERNO` exige um usuário existente com perfil GUIA.

## 8. Opcional: permitir que um gestor cadastre quartos

Esta preparação é realizada pelo ADMIN:

1. Providencie uma conta **GESTOR_HOSPEDAGEM** própria para o integrante. **POST `/api/v1/usuarios`** permite criar usuários de equipe com `nome`, `email`, `cpf`, `senha` e `tipo_usuario = GESTOR_HOSPEDAGEM`.
2. Se a conta já existir, não repita o cadastro: peça ao operador para tratar o perfil existente.
3. Anote o **`id_usuario`** da conta de gestor.
4. Abra **POST `/api/v1/hoteis/{id}/gestores`**, informe o `id_hotel` no parâmetro `id` e envie:

```json
{
  "id_usuario": "COLE_O_ID_DO_USUARIO_GESTOR"
}
```

5. Troque o texto pelo ID numérico real entre aspas e execute. Se informar o campo opcional `cnpj`, ele precisa ser válido; não há necessidade de inventar um documento para preencher o vínculo.
6. O gestor faz seu próprio login no Swagger e segue o item 4 para cadastrar quartos desse hotel.

O vínculo deve estar ativo. Gestor não cadastra hotel novo, não aprova guia e não administra quartos de um hotel ao qual não está vinculado. Acesso administrativo para hotéis de terceiros retorna **403**.

## 9. Conferir o resultado no site e no Android

1. Abra uma janela anônima em **https://44.201.28.10/#/app/home** para conferir o que um visitante vê.
2. Clique em **Atualizar catálogo**. Abra a hospedagem e confira seus tipos de quarto e valores.
3. Abra **https://44.201.28.10/#/app/guides**, atualize o catálogo e confira o guia aprovado.
4. No Android, use **Início** e **Guias**, atualizando o catálogo. A fonte de dados é a mesma AWS; não é necessário gerar outro APK para mostrar novos cadastros.
5. Valide com visitante/CLIENTE: consultas com token de ADMIN podem retornar também registros inativos ou pendentes para administração.

Condições para aparecer publicamente:

| Recurso | Condição |
| --- | --- |
| Hotel | `status = ATIVO` e cadastro **aprovado** (ou cadastrado antes de 02/12 e ainda não editado) |
| Quarto | `status = DISPONIVEL`, quarto aprovado e hotel correspondente publicado |
| Guia | `status = ATIVO`, `status_aprovacao = APROVADO` e ficha aprovada |

Avaliações comerciais não são inventadas. Reserva de quarto com disponibilidade por datas e pagamento comercial ainda não estão implementados; os rascunhos disponíveis não confirmam uma hospedagem.

### Fotos

Fotos são enviadas pelas telas (seção 0). O servidor converte para WebP, remove metadados (EXIF/localização) e guarda os arquivos em um volume persistente da EC2. Foto de cadastro não aprovado só é visível ao titular e ao ADMIN. Use apenas imagens que a equipe tem autorização para utilizar. Hotéis sem foto continuam com a arte ilustrativa.

## 10. Conferir a auditoria dos cadastros

Como ADMIN, abra **Perfil → Logs de auditoria** no site ou no Android:

1. Filtre por **Hotéis**, **Quartos** ou **Guias**.
2. Informe o ID da entidade se quiser localizar um cadastro específico.
3. Confira resultado e evento de cadastro/alteração/aprovação.
4. Abra **Ver detalhes** para consultar os campos permitidos e identificadores de correlação.

Os novos eventos ficam nas tabelas por domínio. **Arquivo legado** contém os 303 registros anteriores preservados; ele não recebe cópias novas dos cadastros da equipe.

## 11. Problemas mais comuns

| Resultado | Como resolver |
| --- | --- |
| 401 / token expirado | Refaça o login no Swagger e atualize **Authorize** |
| 403 / sem permissão | Confira o perfil em `/usuarios/me` e, para gestor, o vínculo ao hotel |
| 404 / não encontrado | Confira rota e tipo de ID: hotel, quarto, guia e usuário possuem IDs próprios |
| 409 / duplicidade ou decisão já realizada | Consulte o cadastro existente antes de repetir o POST ou a aprovação |
| 422 / dados inválidos | Confira JSON, nomes dos campos, números sem moeda/vírgula e IDs como strings numéricas; substitua todos os textos-modelo |
| Cadastro aparece como ADMIN, mas não ao visitante | Confira as condições de publicação e o status do hotel pai |
| Guia ainda não aparece | Confira aprovação e status; use **Atualizar catálogo** ou reabra a tela |
| Dados não aparecem no Android | Confirme o ambiente AWS; não use contas/dados exclusivos de `localhost` e atualize o catálogo |

Não use operações DELETE para corrigir um texto: elas desativam registros. Prefira PATCH para correções e não altere tabelas diretamente no banco.

## Checklist de entrega de cada integrante

- [ ] Conferi se o recurso já existia antes de criar.
- [ ] Cadastrei com minha própria conta e com os dados combinados pela equipe.
- [ ] Guardei os IDs retornados pelo servidor.
- [ ] Relacionei cada quarto ao hotel correto.
- [ ] Confirmei status/quantidade/valores dos quartos.
- [ ] Confirmei a aprovação dos guias.
- [ ] Conferi o catálogo em janela anônima e no Android.
- [ ] Conferi o evento correspondente na auditoria.
- [ ] Enviei à equipe apenas nomes/IDs e evidências sem senha, CPF ou token.
