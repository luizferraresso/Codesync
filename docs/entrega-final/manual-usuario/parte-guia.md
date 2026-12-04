## 1 Entender o perfil de guia

O guia com conta própria mantém sua ficha e responde às solicitações do seu serviço. O perfil não concede administração de hospedagens, julgamento de ocorrências ou autorização de estorno. O vínculo entre conta e ficha é conferido pelo servidor; conhecer o identificador de outro guia não permite editá-lo.

O catálogo distingue guias internos e externos. **Interno**, para o fluxo da plataforma, significa guia vinculado a uma conta capaz de receber e aceitar pedidos. **Externo** é um cadastro de catálogo, sem agenda/checkout interno automático. Isso não significa que o guia seja empregado de um hotel nem que sua contratação exija hospedagem.

Para receber contratação pelo sistema, o guia precisa ter conta ativa, ficha aprovada/publicada, status permitido e diária positiva. Uma descrição pública sem diária ou sem vínculo adequado pode servir apenas para consulta. Cada profissional atende um passeio por dia nesta versão.

## 2 Criar a conta e acessar

### 2.1 Cadastro público de guia

1. Abra a criação de conta e escolha Sou Guia.
2. Informe Nome completo, CPF válido, Data de nascimento, Telefone com DDD e E-mail.
3. Crie a senha e repita em Confirmar senha, seguindo as regras exibidas.
4. Preencha Especialidade, Área de atuação, Descrição profissional e Serviços oferecidos quando disponíveis no formulário inicial.
5. Use Enviar cadastro e confira a confirmação.
6. Faça login para completar sua ficha profissional e as fotos.

![Cadastro de guia. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-cadastro-conta.png)

![Cadastro de guia e Ficha profissional. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-guia-conta.png)

O cadastro de conta não publica automaticamente o serviço. As informações iniciais podem ser complementadas depois, mas a ficha precisa estar completa para envio à análise. Utilize e-mail acessível para receber o código de entrada. CPF não é publicado no catálogo. Evite colocar documentos no texto de apresentação.

### 2.2 Login por senha e código

Informe e-mail/senha e use Entrar. Depois, copie o código de seis números recebido por e-mail para Código de segurança e pressione Verificar e entrar. O código vale cinco minutos e só pode ser utilizado uma vez. A conta só abre quando a segunda etapa é concluída.

Se não receber, confira spam e o e-mail informado, aguarde um minuto e use Voltar ao login para gerar outro desafio. Use o código mais recente. Após cinco erros, há bloqueio temporário de cinco minutos. Na instalação acadêmica, o destinatário pode precisar de autorização do serviço de e-mail. Mensagem de falha de envio exige nova tentativa posterior; ela não elimina a verificação.

### 2.3 Recuperação e saída

No login, a recuperação por e-mail envia uma resposta genérica. Se a conta estiver elegível e o serviço habilitado, abra o link recebido em até vinte minutos e defina a senha. O link é de uso único. Após a mudança, entre novamente e conclua MFA. O bot não recupera senha sem acesso ao e-mail.

Perfil → Sair da conta encerra a sessão. No navegador, ela pertence à aba; no Android, pode persistir ao fechar o app. Em aparelho compartilhado, saia ao terminar. Senha e código não devem ser enviados a clientes ou colegas para que respondam pedidos em seu nome.

## 3 Conhecer a Área do guia

Depois de entrar, abra Perfil → Área do guia. A página apresenta situação e motivo, quando houver, e as seções abaixo.

![Área do guia, aba Resumo, com o botão Editar meu cadastro. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-resumo.png)

| Seção | Utilização |
| --- | --- |
| Resumo | Identificação, apresentação e atalho Editar meu cadastro |
| Contratações | Pedidos, agenda, aceite/recusa/liberação e próximos passos |
| Meu cadastro | Nome profissional, descrição, especialidade, área, serviços, diária e contatos |
| Fotos | Envio, legenda, capa, ordem e remoção das fotos da ficha |
| Situação da aprovação | Conferência de pendências e Enviar para aprovação |

Resumo não é relatório financeiro. A quantidade ou valor de pedidos exibidos na agenda não comprova repasse ao guia. Os recursos de viagem pessoais ficam no menu de conta e são diferentes das contratações do seu serviço.

## 4 Completar e editar a ficha profissional

![Aba Meu cadastro, com os campos da ficha profissional. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-ficha.png)

### 4.1 Dados de apresentação

Abra Meu cadastro ou use Editar meu cadastro no Resumo. Preencha cada campo com informações que o cliente consiga compreender antes de solicitar o passeio.

| Campo | Como preencher |
| --- | --- |
| Nome profissional | Nome que identifica sua apresentação no catálogo; até 120 caracteres |
| Apresentação profissional | Experiência, forma de atuação e proposta do serviço, sem documentos ou dados de clientes |
| Especialidade | Tipo principal de trabalho, como ecoturismo, cultura ou roteiro urbano |
| Área de atuação | Cidade/região em que atende; não significa localização GPS automática |
| Serviços oferecidos | O que está incluído e características do atendimento, com linguagem clara |
| Diária, se informada | Valor de uma diária do serviço em reais; para contratação, precisa ser positiva |
| E-mail/telefone profissional | Contatos da ficha, separados dos dados de login |
| Mostrar e-mail/telefone no catálogo | Autorização de divulgação pública dos contatos escolhidos |

Use Salvar alterações e aguarde a confirmação. Campos alterados e não salvos não estão garantidos no servidor. O e-mail profissional da ficha não muda o e-mail de acesso da conta; o telefone profissional também pode ter finalidade diferente do telefone pessoal.

### 4.2 Diária e preço do passeio

A cobrança de um pedido corresponde à diária cadastrada e congelada pelo servidor ao solicitar. Informar dez pessoas não multiplica automaticamente a diária por dez; horários opcionais também não criam cobrança por hora. O cliente vê o resumo antes de enviar e o valor final é conferido pela API.

Se a diária estiver ausente ou zerada, a contratação pode não estar disponível. Ajuste e siga a aprovação exigida, sem orientar pagamento por fora como se fosse um recurso da plataforma. Alterar a diária da ficha não reescreve automaticamente o preço de uma contratação já criada.

### 4.3 Edição, revisão e conflito de versão

Alterações de apresentação e fotos podem levar a ficha a rascunho para nova análise, retirando a publicação até aprovação. Isso é diferente de cancelamento das contratações existentes. Planeje a manutenção e acompanhe a Situação da aprovação depois de salvar.

Se outra sessão mudou a ficha, a tela pode avisar que o cadastro foi alterado. Atualize, confira os dados atuais e reaplique a mudança necessária. Não repita o envio sem ler a nova versão. A conta só administra a própria ficha; contatos e fotos de outro guia não ficam disponíveis para edição.

## 5 Enviar e organizar fotos

![Aba Fotos, com Selecionar foto, Legenda e Enviar foto. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-fotos.png)

![Aba Fotos e aba Situação da aprovação. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-guia-fotos.png)

### 5.1 Enviar uma imagem

1. Abra Fotos na Área do guia.
2. Use Selecionar foto e escolha arquivo JPEG, PNG ou WebP.
3. Aguarde a preparação/redução quando o arquivo for grande.
4. Confira a Prévia da foto selecionada e preencha Legenda se desejar, até 150 caracteres.
5. Use Enviar foto e aguarde o processamento.
6. Confira se a imagem foi incluída na lista e se a capa está adequada.

Somente selecionar o arquivo não o envia. A ficha admite até dez fotos; o servidor limita o arquivo a cinco MiB e a imagem a dezesseis megapixels. O frontend reduz fotos grandes quando consegue abri-las. Para HEIC ou formato não aceito, converta para JPEG/PNG/WebP antes do envio.

Use imagens próprias ou autorizadas que representem seu serviço. Não publique documento, cartão, conversa ou foto identificável de cliente sem autorização adequada. Uma foto de outro profissional não deve ser apresentada como sua.

### 5.2 Definir capa, ordenar e remover

Definir capa escolhe a imagem principal. Mover antes/depois altera a posição; as ações de borda podem estar desabilitadas no primeiro/último item. Remover foto exige confirmação. A remoção não cria outra foto automaticamente; se você ficar sem imagem, adicione uma antes do envio para análise.

As fotos do cadastro ficam sujeitas à publicação da ficha. Uma imagem salva não necessariamente está pública enquanto o cadastro estiver em rascunho, enviado ou reprovado. Mudanças de capa/ordem também são alterações do cadastro e devem ser acompanhadas na situação.

## 6 Enviar para aprovação e acompanhar

1. Confira nome, apresentação, especialidade, área e serviços.
2. Adicione pelo menos uma foto da ficha.
3. Verifique a diária se pretende receber pedidos pelo sistema e revise os contatos autorizados.
4. Abra Situação da aprovação.
5. Use Enviar para aprovação e aguarde a confirmação.

![Aba Situação da aprovação, com o botão Enviar para aprovação. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-situacao.png)

| Situação | O que fazer |
| --- | --- |
| Rascunho | Completar dados/fotos e enviar |
| Enviado para aprovação | Aguardar a análise e acompanhar |
| Em análise, quando apresentada | Cadastro em conferência pela equipe |
| Reprovado | Ler o motivo, corrigir e reenviar |
| Aprovado | Conferir a ficha pública e elegibilidade para contratação |

O botão pode ficar desabilitado quando o cadastro já estiver enviado ou aprovado. Não há prazo garantido de decisão nem autopublicação. Se a ficha não aparecer no catálogo, confira situação, conta/status, diária, vínculo e eventual restrição. Evite novo cadastro para corrigir a mesma ficha.

## 7 Receber e ler solicitações

### 7.1 Consultar a agenda

Abra Contratações e acompanhe os grupos Hoje, Aguardando sua resposta, Próximos passeios e Passados/encerrados. Atualize a lista pelos controles disponíveis quando precisar de conferência mais recente. O sistema não envia notificação de novo pedido por e-mail ou push como função garantida; verifique a área regularmente.

![Agenda de contratações do guia. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-agenda.png)

![Agenda de contratações e Perfil do guia. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-guia-agenda.png)

Nos cards, confira número da contratação/reserva, nome permitido do cliente, data, horário quando informado, pessoas, valor, mensagem e situação. Uma mensagem pode sugerir roteiro/ponto de encontro, mas não substitui a combinação final. Não aceite somente porque o cliente escreveu que já pagou; use o estado confirmado pelo sistema.

### 7.2 Regras do pedido

O cliente pode pedir data entre amanhã e 180 dias e de uma a cinquenta pessoas. Horários são opcionais e o fim deve ser posterior ao início quando ambos forem preenchidos. A plataforma admite **um passeio por dia por guia**, mesmo que dois pedidos informem horários distintos.

Solicitação não é confirmação e não gera pagamento antes do aceite. Um cliente possui limite de pedidos pendentes. Quando o dia passa sem resolução, a agenda pode apresentar Data passada; isso não significa conclusão de serviço ou pagamento.

### 7.3 Dados do cliente

Antes do pagamento, você recebe primeiro nome e informações necessárias para avaliar o pedido. Com pagamento confirmado, nome completo e contatos permitidos são liberados. CPF não é apresentado. O sistema não informa o hotel em que a pessoa está hospedada, mesmo se ela veio pelo atalho de uma reserva de hotel.

Não peça que o cliente envie documento, senha ou cartão pela mensagem de solicitação. Os dados recebidos devem ser usados para o atendimento do passeio e não publicados em redes ou capturas de tela compartilhadas.

## 8 Aceitar e recusar pedidos

### 8.1 Aceitar

1. Abra o pedido aguardando resposta e confira data, pessoas, mensagem e valor.
2. Confirme que você pode atender aquele dia inteiro segundo a regra da plataforma.
3. Use a ação de aceite.
4. Leia o diálogo Aceitar este passeio?. Ele informa que a data ficará reservada e os demais pedidos pendentes do mesmo dia serão recusados automaticamente.
5. Confirme em Aceitar passeio e aguarde Passeio aceito. O cliente já pode pagar.

![Agenda com o pedido Aguardando sua resposta e os botões Aceitar e Recusar. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-guia-aceite.png)

![Agenda com o pedido Aguardando sua resposta e os botões Aceitar e Recusar. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-guia-aceite.png)

O aceite reserva a data no sistema e libera o pagamento ao cliente. Ele ainda não é prova de pagamento. Se outro aceite concorrente ocupou o dia, a API pode informar conflito; atualize a agenda em vez de tentar prometer os dois serviços.

### 8.2 Recusar

1. Confira se é o pedido correto.
2. Use Recusar e leia a confirmação.
3. Confirme a ação e confira a situação atualizada.

O cliente vê a solicitação como cancelada/recusada conforme a apresentação da contratação. A recusa nesse fluxo ocorre antes de cobrança. Você não pode usar Recusar como maneira de cancelar um passeio pago; nesse caso existe o pedido de estorno com análise humana.

### 8.3 Resultado de falha ou repetição

Durante uma ação, aguarde o processamento. Se houver erro, leia a mensagem e atualize a agenda antes de repetir. A resposta pode indicar alteração de estado, restrição ou outra solicitação já aceita. Não conclua que o cliente está atendido ou recusado sem confirmar o estado exibido após a operação.

## 9 Liberar uma data aceita

Quando o pedido foi aceito e o cliente ainda não iniciou qualquer tentativa de pagamento, a agenda pode oferecer Liberar data. Abra o diálogo, confira o cancelamento do passeio e confirme. A liberação encerra aquela contratação e torna a data novamente disponível pelas regras da aplicação.

Depois que o cliente iniciou o pagamento, a liberação normal não é permitida, mesmo que ele ainda não tenha voltado à tela. Um checkout pode ter resultado financeiro em conferência. Não combine um segundo passeio pelo sistema antes de resolver o estado do primeiro. Passeio pago segue estorno total aprovado e confirmado; pedir o estorno não libera imediatamente o dia.

Um pedido aceito e não pago pode manter o dia ocupado até o cancelamento permitido ou a liberação anterior ao início do pagamento. A plataforma não implementa uma política automática completa de expiração de aceite por tempo de espera.

## 10 Acompanhar pagamento e preparar o passeio

### 10.1 Situações e limites financeiros

| Situação | Significado para o guia |
| --- | --- |
| Aguardando resposta | Você ainda deve aceitar ou recusar |
| Aceito/aguardando pagamento | Data comprometida para o cliente, sem pagamento confirmado |
| Em pagamento, quando apresentada | Há tentativa que impede liberação simples; aguardar conferência |
| Confirmado e pago | O servidor verificou aprovação; seguir os próximos passos |
| Cancelado/recusado | Contratação encerrada conforme a regra do estado |
| Data passada | Dia já passou; não equivale a serviço concluído registrado |

O guia não marca manualmente um pagamento como aprovado. O cliente paga no checkout de teste e precisa consultar a situação quando retornar. A plataforma ainda não recebe atualização por webhook; pode haver espera até nova consulta. Informe o número do serviço em caso de dúvida, sem pedir comprovante como substituto da situação validada pela API.

O valor exibido não é saldo bancário do guia. O sistema não tem extrato de repasse, saque, split ou recebimento em conta do profissional. Não há promessa de crédito ao guia em determinado prazo pela interface desta entrega.

### 10.2 Contatos e ponto de encontro

Em passeio pago, leia Próximos passos e utilize os contatos permitidos para combinar ponto de encontro e horário. O sistema não possui campo estruturado de encontro nem rastreamento de localização. A mensagem inicial pode ajudar, mas confirme diretamente com o cliente.

A agenda não expõe dados da hospedagem e não confirma que o cliente fez check-in em hotel. Hospedagem e passeio possuem reservas, contatos e pagamentos separados. Alterar um deles não remarca automaticamente o outro.

### 10.3 Adicionar ao calendário

Use Adicionar ao calendário no passeio quando a ação estiver disponível. O sistema baixa `.ics` com data e horários informados; sem horário válido, a apresentação pode ser de dia inteiro. Abra/importe na agenda escolhida. No Android, o aplicativo associado ao arquivo depende do aparelho.

O calendário é uma cópia do evento, sem sincronização automática posterior. Cancelar ou alterar a situação no HospedJá não garante atualização daquele item na agenda externa; confira e mantenha a cópia conforme necessário. A presença do evento não prova pagamento.

## 11 Solicitar estorno ao cliente

1. No card pago, abra Solicitar ou acompanhar estorno.
2. Confira a reserva do seu passeio.
3. Descreva o Motivo do pedido, de dez a mil caracteres.
4. Use Solicitar análise de estorno total.
5. Acompanhe usando Atualizar situação.

Um ADMIN humano independente decide antes da execução. O guia não autoriza a própria devolução e não escolhe uma conta destinatária; o estorno é total ao cliente original. Pedido, autorização, processamento, resultado em conferência e confirmação são etapas diferentes.

Se o pedido for recusado, consulte o motivo. Se estiver em conciliação, aguarde conferência administrativa; não envie outro pagamento/devolução por fora como se fosse ação da plataforma. O dia do guia e o serviço só são liberados após a confirmação do estorno pelo provedor. Crédito em banco/fatura depende do meio de pagamento e não tem prazo garantido no aplicativo.

O vínculo de guia não permite devolver pagamento de hotel do cliente. Para os dois serviços, cada titular/profissional autorizado solicita a análise da sua própria contratação. Não há estorno parcial, multa automática ou julgamento financeiro pelo SAC.

## 12 Registrar ocorrência e pedir revisão

Abra Perfil → Ocorrências e minha situação. Na parte de registro, selecione Tipo do alvo, informe o identificador correto e descreva o ocorrido. O campo opcional de reserva exige vínculo permitido; não associe reserva de terceiro como se fosse sua. Quando a associação não for autorizada, descreva o contexto e o número no relato para conferência humana, sem documentos ou dados desnecessários do cliente.

A tela também mostra sua Situação disciplinar autorizada. Uma advertência não bloqueia contratações. Suspensão temporária e bloqueio impedem novas contratações/publicações do alvo enquanto vigentes, preservando consultas e reservas existentes. A suspensão tem término informado pelo ADMIN; bloqueio não tem encerramento automático por prazo.

Para solicitar revisão, registre ocorrência citando o número da penalidade e os fatos. O envio não revoga a medida e não aplica pena à outra parte. Somente ADMIN autorizado registra a análise e eventual revogação fundamentada. A administração não pode julgar o próprio caso; não há decisão automática por IA.

Pendência editorial e situação disciplinar são controles diferentes. Corrigir sua foto/descrição e reenviar atende à análise de publicação, mas não revoga suspensão. A ausência de pedidos também pode resultar de diária ausente, ficha não publicada ou demanda, sem significar penalidade.

## 13 Cuidar da conta, do atendimento e da aparência

### 13.1 Dados pessoais e segurança

No Perfil, Editar perfil permite nome, telefone e nascimento. E-mail aparece somente leitura e CPF não é exibido. Os contatos dessa tela não substituem os profissionais da ficha; confira qual informação deseja alterar.

Em Segurança, preencha Senha atual, Nova senha e Confirmar nova senha e use Alterar senha. A mudança exige nova entrada e revoga sessões antigas. Se a senha atual estiver incorreta, o sistema não considera a alteração concluída. Use recuperação por e-mail quando necessário.

### 13.2 SAC automático

Retorne ao Perfil e abra Atendimento online (SAC), ou use o botão flutuante nas telas de conta. Escreva a dúvida e aguarde a resposta. O atendimento possui histórico próprio da conta e pode responder com IA ou FAQ de contingência.

O bot explica o uso, mas não aceita/recusa pedido, publica ficha, cobra, estorna, aplica pena ou transfere a atendente humano. O sistema não possui fila de operador integrada. Não envie senha, código, cartão, CPF ou dados bancários pela conversa.

### 13.3 Aparência e navegação pessoal

Em Aparência, escolha Claro, Escuro ou Sistema; no computador, o botão sol/lua também alterna. A preferência fica no dispositivo. Teclado Tab/Enter pode ser usado nos controles e a interface respeita redução de movimento.

Favoritos e Minhas reservas são funções pessoais da conta para uso como viajante, enquanto Contratações é a agenda do seu trabalho. Se você contratar um hotel ou outro guia como cliente, siga o Manual do cliente para aquele contexto. Não confunda a sua reserva pessoal com pedido de um cliente ao seu serviço. O perfil GUIA não possui acesso ao painel geral de logs ou à área de gestão de hotel.

## 14 Rotina de uso e resolução de dificuldades

No início do dia, consulte Hoje, Aguardando sua resposta e Próximos passeios. Leia cada solicitação e responda conforme sua disponibilidade real. Depois de aceitar, acompanhe o pagamento; para serviço pago, combine encontro pelos contatos liberados e confira o calendário. Não existe botão para registrar presença, concluir operacionalmente o passeio ou avaliar o cliente nesta versão.

| Dificuldade | Verificação indicada |
| --- | --- |
| Área do guia não aparece | Conta correta e perfil GUIA; atualizar sessão após mudanças administrativas |
| Ficha ausente/incompleta | Completar apresentação, especialidade, região, serviços e foto; verificar vínculo da conta |
| Não consigo enviar para análise | Conferir campos obrigatórios e ao menos uma foto enviada de verdade |
| Foto recusada | Formato JPEG/PNG/WebP, tamanho/pixels e limite de dez; converter/reduzir se necessário |
| Ficha aprovada sem contratação | Diária positiva, conta ativa, tipo interno, publicação e ausência de restrição |
| Aceite retornou conflito | Outro pedido pode ter ocupado o mesmo dia; atualizar agenda |
| Não aparece Liberar data | Houve pagamento/tentativa ou o estado não permite liberação simples |
| Cliente diz que pagou, card ainda aguarda | Orientar a verificar pagamento na própria reserva; não marcar como pago manualmente |
| Contato do cliente não aparece | Pagamento ainda não confirmado ou contato não informado |
| Pedido de estorno não liberou o dia | Serviço permanece reservado até confirmação do provedor |
| Código não chega | Conferir e-mail/spam, esperar um minuto e voltar ao login; instalação acadêmica pode limitar destinatários |
| Dados não salvam por versão | Atualizar, ler a alteração de outra sessão e reaplicar o necessário |

Antes de publicar a ficha, confira verdade e clareza da apresentação, diária, contatos e autorizações, fotos e situação. Antes de cada passeio, confira data, cliente, pessoas, pagamento e encontro. Ao encerrar o uso em aparelho compartilhado, saia da conta.

Os exemplos e capturas da entrega usam dados fictícios. Não representam aprovação profissional externa, contratação comercial ou promessa de demanda. O sistema não oferece avaliação de guia, passeio de múltiplos dias em um pedido, repasse automático ou alteração unilateral de passeio pago pela área do guia.
