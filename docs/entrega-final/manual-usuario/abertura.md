## Parte A · Visão geral, acesso e perfis

### A.1 Identificação do sistema

**Nome:** HospedJá, desenvolvido pela equipe CodeSync (Grupo 3) na disciplina Projeto de Software 2, UNIUBE. Esta é a edição do **Checkpoint 4**, a entrega final do projeto, revisada em 7 de dezembro de 2026. Ela descreve a versão publicada na AWS (código `b921302`), a mesma que roda no site e no aplicativo Android.

**Finalidade:** reunir em um só lugar a busca e a reserva de hospedagens, a contratação de guias de turismo para passeios, o pagamento de teste pelo Mercado Pago, o cadastro profissional de hotéis e guias e a administração da plataforma.

**Público-alvo:**

| Público | Quem é | Para que usa o sistema |
| --- | --- | --- |
| Cliente (viajante) | Pessoa que quer se hospedar ou contratar um passeio | Pesquisar cidades, reservar, pagar, acompanhar e pedir estorno |
| Hotel (gestor da hospedagem) | Responsável por pousada, hotel, resort ou hostel | Cadastrar hospedagem, quartos e fotos e consultar as reservas |
| Guia de turismo | Profissional que oferece passeios | Manter a ficha profissional e atender pedidos de passeio |
| Administrador | Equipe da plataforma | Aprovar cadastros, decidir estornos e ocorrências e consultar a auditoria |

**Funcionalidades principais:**

| Área | O que o sistema oferece |
| --- | --- |
| Conta e segurança | Cadastro, login com senha e código enviado por e-mail, recuperação de senha, alteração de senha, tema claro, escuro ou do sistema |
| Catálogo | Cards de cidades com fotos, pesquisa por destino, datas e hóspedes, categorias, favoritos e histórico de buscas |
| Reservas | Reserva de quartos, rascunho, cancelamento, detalhe com próximos passos, histórico registrado, mapa e calendário |
| Pagamento | Checkout Mercado Pago em ambiente de teste, conferência da situação e pedido de estorno total |
| Guias | Catálogo de guias, solicitação de passeio, aceite do guia, pagamento próprio e agenda do guia |
| Cadastro profissional | Hospedagem em cinco etapas, tipos de quarto, fotos, ficha do guia e aprovação pela administração |
| Atendimento | SAC automático (chatbot), com consulta das próprias reservas e busca por datas, e registro de ocorrências com análise humana |
| Administração | Aprovação de cadastros, decisão de estornos, penalidades e logs de auditoria |

**Onde acessar:** no navegador, pelo endereço acadêmico [https://44.201.28.10/](https://44.201.28.10/), ou no aplicativo Android (APK) do mesmo projeto. As duas versões têm as mesmas funções; muda o layout. No computador, o menu fica no topo; no celular, na barra inferior. O pagamento é de **teste**: não use cartão real nem dados pessoais verdadeiros.

### A.2 Como usar este manual

O manual segue a ordem do uso: primeiro esta parte, que explica o sistema, o acesso e os perfis; depois uma parte para cada perfil (B Cliente, C Guia, D Hotel, E Administrador); por fim, as mensagens do sistema (F) e os problemas frequentes (G). Use o sumário para ir direto ao que precisa.

- Os nomes de **botões, menus, campos e opções** aparecem como estão na tela, por exemplo Entrar, Perfil e Criar Conta.
- Cada figura traz o número, o nome da tela e a versão: **web** (computador) ou **mobile** (celular e aplicativo Android).
- As figuras identificadas como **dados fictícios** foram geradas em um computador, com o mesmo código de tela da versão publicada e com as respostas do servidor simuladas: elas mostram a interface, mas não registram operações reais. As três figuras do **aplicativo Android real** (A.6) foram tiradas de um celular ligado ao sistema publicado. Nomes, valores e datas da sua conta serão diferentes.
- Cada procedimento é numerado. Execute os passos na ordem e leia o aviso que aparece depois de cada ação.
- Procure o capítulo do seu perfil na tabela de A.4. Se nunca usou o sistema, leia antes A.3.

### A.3 Acesso ao sistema

Esta seção vale para todos os perfis. O detalhe de cada tela de erro está na Parte F.

**Acessar o sistema**

1. No navegador, abra o endereço acadêmico, ou toque no ícone do HospedJá no celular.
2. No primeiro uso do aplicativo Android, passe pela apresentação inicial com Próximo e Começar (ou Pular).
3. Na página inicial, você pode ver as cidades e as hospedagens sem conta. Para reservar, favoritar ou usar o SAC, use Entrar, no topo (web) ou na barra de início (mobile).

![Tela de login: campos E-mail e Senha, atalho Esqueci a senha, botão Entrar e o link Criar conta. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-login.png)

![Telas de login e de recuperação de senha. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-acesso.png)

**Criar a conta (primeiro acesso)**

1. Na tela de login, toque em Criar conta.
2. Escolha Sou Cliente ou Sou Guia. O perfil de hotel começa com uma conta de cliente (veja a Parte D).
3. Preencha os campos e pressione Criar Conta. O passo a passo completo está em B.2 (cliente) e C.2 (guia).

**Fazer login**

1. Informe E-mail e Senha e pressione Entrar uma vez.
2. Abra o e-mail cadastrado, copie o código de seis números e digite em Código de segurança.
3. Pressione Verificar e entrar. O código vale cinco minutos e só pode ser usado uma vez.

A tela dessa etapa aparece em B.3.1.

**Recuperar a senha**

1. Na tela de login, toque em Esqueci a senha.
2. Informe o e-mail da conta e envie. A resposta é sempre a mesma, exista ou não o e-mail.
3. Abra o link recebido por e-mail (vale vinte minutos), digite a nova senha duas vezes e use Salvar nova senha.

**Sair (logout)**

1. Abra Perfil.
2. Role até o fim e toque em Sair da conta. Faça isso sempre que usar um computador compartilhado.

### A.4 Perfis de usuário e permissões

O perfil é definido pelo servidor, nunca pelo cadastro público. Quem se cadastra como Cliente ou como Guia recebe esse perfil; o acesso de gestor de hospedagem é concedido depois da aprovação do cadastro, e o administrador é uma conta interna da equipe.

| Perfil | O que pode fazer | O que não pode |
| --- | --- | --- |
| Visitante (sem login) | Ver cidades, hospedagens, quartos e guias; pesquisar | Reservar, favoritar, pagar ou usar o SAC |
| CLIENTE | Pesquisar, favoritar, reservar, pagar, cancelar, pedir estorno, contratar guia, registrar ocorrência, usar o SAC, editar o próprio perfil e cadastrar uma hospedagem (Parte B) | Ver reservas de outras pessoas ou usar telas de administração |
| GUIA | Manter a ficha e as fotos, enviar para aprovação, aceitar ou recusar passeios, liberar data, pedir estorno do passeio e registrar ocorrência (Parte C) | Administrar hotéis, decidir estornos ou julgar ocorrências |
| GESTOR_HOSPEDAGEM | Gerenciar as hospedagens vinculadas: dados, endereço, quartos, fotos, agenda de reservas, pedido de estorno e logs do próprio hotel (Parte D) | Ver outro hotel, alterar reserva ou decidir estorno |
| ADMIN | Aprovar ou reprovar cadastros, autorizar e executar estornos, analisar ocorrências, aplicar e revogar penalidades, consultar toda a auditoria (Parte E) | Decidir caso em que tenha conflito de interesse |

O perfil OPERADOR_SAC existe no sistema como perfil interno de atendimento e não tem área própria nesta versão. Todas as contas também têm Favoritos, Minhas reservas, Editar perfil, Segurança, Ocorrências e SAC.

### A.5 Cadastro e gerenciamento: quem faz o quê

A tabela resume as operações de **cadastrar, consultar, alterar e excluir** em cada área. A palavra "excluir" significa remover da vista do usuário, porque o sistema preserva o histórico de reservas, pagamentos e auditoria.

| Assunto | Cadastrar | Consultar | Alterar | Excluir ou desfazer |
| --- | --- | --- | --- | --- |
| Conta | Criar Conta (B.2, C.2) | Perfil | Editar perfil e Segurança (B.14) | Não há exclusão de conta pela tela |
| Favoritos | Coração no card | Favoritos | — | Coração de novo |
| Buscas | Automático ao pesquisar | Buscas recentes | — | Limpar histórico |
| Reserva | Reservar (B.7) ou rascunho | Reservas e detalhe (B.9) | Observações da reserva pendente | Cancelar reserva; paga, pedir estorno (B.10) |
| Hospedagem | Cadastrar minha hospedagem (D.4) | Gerenciar hospedagem | Aba Dados e Endereço (D.7) | Não há exclusão pela tela |
| Quarto | Adicionar tipo de quarto (D.5) | Aba Quartos | Editar quarto e fotos | Situação do quarto |
| Fotos | Enviar fotos (D.6, C.5) | Aba Fotos | Definir capa e ordem | Remover foto, com confirmação |
| Ficha do guia | Cadastro de guia (C.2, C.4) | Área do guia | Aba Meu cadastro | Não há exclusão pela tela |
| Passeio | Solicitar passeio (B.11) | Reservas / Contratações | — | Cancelar pedido; guia pode recusar ou liberar a data |
| Ocorrência | Registrar ocorrência (B.13) | Ocorrências e minha situação | Análise pelo ADMIN | Não se exclui; fica no histórico |
| Cadastros profissionais | Envio para aprovação | Administração de cadastros | Aprovar ou reprovar (E.2) | Reprovação devolve ao titular |

### A.6 Web e mobile

O site se adapta ao tamanho da tela e o aplicativo Android usa as mesmas telas. As telas são apresentadas em figuras **web** e, para as principais, também em figuras **mobile**.

| Elemento | Web (computador) | Mobile (celular e aplicativo) |
| --- | --- | --- |
| Menu principal | Barra no topo: Início, Favoritos, Guias, Reservas, Perfil | Barra na parte de baixo, com os mesmos itens |
| Pesquisa | Barra com Onde, Check-in, Check-out e Quem | Botão Para onde? e etapas com Continuar |
| Botão do SAC | Botão redondo no canto inferior direito | O mesmo botão, acima da barra inferior |
| Tema | Botão de sol ou lua no topo | Opção Aparência no Perfil |
| Voltar | Botão de seta na tela e voltar do navegador | Botão de seta na tela e voltar do aparelho |
| Pagamento | Abre o Mercado Pago em outra aba | Abre o navegador do aparelho; volte ao app e use Verificar pagamento |

**Capturas reais do aplicativo Android.** As três figuras abaixo foram tiradas do aplicativo instalado em um celular Motorola moto g60s, com Android, ligado ao sistema publicado, na versão do manual (`b921302`). Mostram apenas telas públicas do catálogo, sem dados de conta, e estão no tema escuro, uma das três opções de aparência (B.14). A barra de status do aparelho foi removida da imagem.

![Aplicativo Android real: Início, com os cards de cidades, e a etapa Para onde? da pesquisa. Captura do aparelho.](imagens/manual/fig-celular-inicio-pesquisa.png)

![Aplicativo Android real: hospedagens de uma cidade e página da hospedagem, com galeria, comodidades e o botão Ver quartos. Captura do aparelho.](imagens/manual/fig-celular-hospedagem.png)

![Aplicativo Android real: seção Quartos de uma hospedagem e catálogo de Guias locais. Captura do aparelho.](imagens/manual/fig-celular-quartos-guias.png)
