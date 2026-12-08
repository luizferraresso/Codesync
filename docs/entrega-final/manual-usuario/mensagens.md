## Parte F · Mensagens e validações

O sistema responde a cada ação com um aviso na própria tela. Avisos de **sucesso** confirmam que a operação foi gravada; **avisos** pedem atenção e **erros** indicam que nada foi feito. Os campos com problema ficam com borda vermelha e o foco vai ao primeiro deles.

![Criar Conta enviada sem preencher os campos: aviso no topo e mensagem sob cada campo. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-cadastro-validacao.png)

![Criar Conta enviada sem preencher os campos. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-cadastro.png)

### F.1 Mensagens de validação de campos

| Mensagem | Onde aparece | Como proceder |
| --- | --- | --- |
| Confira os campos destacados. Informe seu nome completo. | Topo de Criar Conta | Corrija os campos em vermelho e envie de novo |
| Informe seu nome completo. | Nome completo | Digite nome e sobrenome |
| Informe um CPF válido. | CPF | Digite os onze números de um CPF válido e não usado em outra conta |
| Informe sua data de nascimento. | Data de nascimento | Escolha uma data que não esteja no futuro |
| Informe o telefone com DDD. | Telefone com DDD | Digite DDD e número |
| Informe um e-mail válido. | E-mail | Use um endereço no formato nome@dominio.com ao qual você tenha acesso |
| A senha precisa ter pelo menos 10 caracteres. | Senha | Crie uma senha com dez a 72 caracteres |
| A senha ultrapassa o limite de 72 bytes. Reduza seu tamanho. | Senha | Use menos caracteres, principalmente se houver acentos |
| As senhas precisam ser iguais. | Confirmar senha | Digite a mesma senha nos dois campos |
| Informe um motivo de reprovação com pelo menos 10 caracteres. | Reprovar cadastro (administrador) | Escreva o motivo com dez ou mais caracteres |
| Justificativa (mínimo de 10 caracteres) | Decisões humanas (administrador) | Preencha antes de autorizar, recusar ou executar |

### F.2 Mensagens de sucesso

| Mensagem | Quando aparece | O que fazer em seguida |
| --- | --- | --- |
| Senha redefinida com sucesso. As sessões anteriores foram encerradas. | Depois de Salvar nova senha | Volte ao login e entre com o código de e-mail |
| Reserva cancelada com sucesso. | Depois de Confirmar cancelamento | Confira se a situação mudou para Cancelada |
| Cadastro enviado para aprovação. / Cadastro enviado. Aguarde a análise da equipe. | Depois de enviar hospedagem ou guia | Acompanhe a Situação do cadastro |
| Cadastro aprovado e publicado. | Quando o administrador aprova | O cadastro já aparece no catálogo |
| Operação registrada. Confira a situação atual abaixo. | Depois de uma ação administrativa | Leia o novo estado na própria tela |
| Reserva confirmada / Pagamento aprovado | Depois da conferência do Mercado Pago | Consulte os Próximos passos no detalhe |

![Mensagem de sucesso depois de Salvar nova senha, com o botão Entrar com a nova senha. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-senha-redefinida.png)

### F.3 Avisos e erros do sistema

| Mensagem | Significado | Como proceder |
| --- | --- | --- |
| Não foi possível conectar. Verifique sua conexão e tente novamente. | O aparelho não alcançou o servidor | Confira a internet e use Tentar novamente. Não repita um pagamento |
| Não foi possível concluir a operação. Tente novamente. | Falha genérica do servidor | Aguarde alguns instantes e repita uma vez |
| A operação demorou demais e foi interrompida. | A conexão estava lenta, comum com fotos grandes | Use uma imagem menor ou uma rede melhor |
| Este quarto não está mais livre nessas datas. Escolha outras datas ou outro quarto. | Outra reserva ocupou a vaga | Altere as datas ou o quarto |
| Ainda não recebemos a confirmação do Mercado Pago. Pix e boleto podem levar alguns minutos; consulte novamente. | O pagamento ainda não foi confirmado | Aguarde e use Verificar pagamento ou Consultar novamente |
| Tentativa expirada | O link de pagamento venceu | Volte à reserva; pode ser possível iniciar outra tentativa |
| Sua sessão terminou. Entre novamente para continuar. | O login venceu | Entre de novo com senha e código |
| Código incorreto, já utilizado ou expirado. | O código de e-mail está errado, já foi usado ou passou de cinco minutos | Use o código mais recente; após cinco erros, aguarde cinco minutos |
| Não foi possível enviar o código. Aguarde um minuto e tente novamente. | O envio do e-mail falhou ou foi pedido em sequência | Espere um minuto e volte ao login |
| Não foi possível reduzir esta foto para 5 MiB. Escolha outra imagem. | Foto muito pesada | Escolha outra imagem JPEG, PNG ou WebP |
| Registro alterado; atualize a tela | Outra pessoa alterou o mesmo cadastro | Atualize a tela, confira a mudança e refaça só o necessário |
| Nao foi possivel concluir o cadastro com estes dados. Se voce ja tem conta, entre ou recupere a senha. | Algum dado já está associado a uma conta (o sistema não diz qual) | Entre ou recupere a senha; não troque documentos para contornar |

### F.4 Como proceder em qualquer erro

1. Leia a mensagem inteira: ela diz o campo ou a causa.
2. Corrija o que foi pedido e repita **uma vez** a ação.
3. Se for pagamento, nunca crie outra cobrança antes de consultar a situação da reserva.
4. Se o erro persistir, use o SAC ou registre uma ocorrência (B.12 e B.13), sem enviar senha, código ou cartão.
