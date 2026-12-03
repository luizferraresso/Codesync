# Documento técnico final do HospedJá

Projeto de Software 2 · UNIUBE · Turma 11 · CodeSync · Grupo 3

**Destinatário:** professor orientador Marcus Artiaga Colantoni. **Equipe registrada no projeto:** Luiz Felipe Ferraresso, Joao Lucas, Vitor, Enzo e Igor. **Edição:** 3 de dezembro de 2026. **Base de código:** `main`, commit `929bf724e23345eb51036ec19e6e30747f511491`, após integração do PR de cidades em cards.

O HospedJá reúne pesquisa de hospedagens, reserva de quartos, contratação de guias, pagamento de teste, atendimento automático e administração. Este documento explica sua construção, arquitetura, tecnologias, persistência, regras, interfaces, segurança, qualidade e operação. Os três manuais de uso complementam a descrição técnica com procedimentos de cliente, gestor de hospedagem e guia.

## 1 Visão geral e delimitação da entrega

### 1.1 Problema e proposta

O projeto organiza a relação entre quem procura uma hospedagem, quem administra o estabelecimento e quem oferece passeios. O cliente pesquisa um destino, compara diárias, escolhe quartos e datas e acompanha a reserva. O gestor apresenta a hospedagem e os tipos de quarto e consulta a agenda de hóspedes. O guia mantém sua ficha profissional e decide sobre solicitações de passeios. A administração revisa cadastros, ocorrências, penalidades e pedidos de estorno.

A proposta integra esses fluxos no mesmo sistema, com identidade, banco e auditoria compartilhados. A hospedagem e o passeio continuam serviços independentes: a contratação de um guia não exige reserva de hotel e cada serviço tem sua própria reserva e seu próprio pagamento. Não há repasse automático entre a conta recebedora da plataforma e os profissionais.

### 1.2 Código integrado e publicação

Esta edição descreve o código integrado até o commit de referência. Código integrado, teste local e publicação são evidências diferentes. Em 03/12/2026, às 21h31 UTC, a consulta anônima à aplicação pública confirmou `/health` com 200 e pagamento habilitado em modo de teste. A consulta a `/api/v1/hoteis/cidades` respondeu 422, compatível com uma publicação anterior à nova rota. Portanto, o início por cidades está integrado e validado, mas sua presença no site público ainda não foi confirmada nesta edição.

As instruções dos manuais acompanham a versão da entrega e explicam como continuar quando o site ainda apresenta a entrada anterior por hospedagens. O endereço público acadêmico é [https://44.201.28.10/](https://44.201.28.10/). O certificado HTTPS foi aceito com verificação normal na consulta citada. O endereço e a disponibilidade dependem da continuidade da infraestrutura acadêmica.

### 1.3 Abrangência funcional

| Área | Funcionalidades implementadas |
| --- | --- |
| Identidade | Cadastro de cliente e guia, validação de CPF/CNPJ, login por senha e código de e-mail, sessão JWT, perfil, troca e recuperação de senha |
| Descoberta | Cidades em cards com fotos licenciadas, autocomplete de cidades/bairros, cidade/UF, datas, hóspedes, categorias, detalhes, quartos e diárias |
| Conta do viajante | Favoritos persistidos, cinco pesquisas recentes, reservas, rascunhos, pagamento, detalhe, calendário e solicitação de estorno |
| Hospedagem | Solicitação em cinco etapas, endereço por CEP, contatos, quartos, fotos, revisão/publicação e agenda de reservas por hotel |
| Guia | Cadastro, apresentação, contatos, fotos, aprovação, diária, solicitações, aceite/recusa/liberação, agenda e calendário |
| Pagamento | Checkout Pro Mercado Pago em ambiente de teste, idempotência, consulta verificada, aprovação tardia e conciliação de estorno total |
| Atendimento | SAC autenticado com contexto do catálogo, histórico próprio, DeepSeek quando configurado e FAQ de contingência |
| Governança | Ocorrências, análise humana versionada, advertência, suspensão, bloqueio, revogação e impedimento de decisão sobre caso próprio |
| Administração | Revisão de cadastros, correção, aprovação/reprovação, criação administrativa de perfis, vínculos de gestores e auditoria |
| Plataforma | Site responsivo, tema claro/escuro/sistema, acessibilidade, APK Android com a mesma interface e API |

### 1.4 Elementos que permanecem fora do produto entregue

O banco contém modelos de avaliações e de atendimento humano, mas a presença das tabelas não cria essas funções na interface. Não há avaliação de hóspedes/guias, painel de operador SAC, escalonamento humano, webhook de pagamento, worker de conciliação, split financeiro, repasse automático, política de multas, cancelamento automático por antecedência de sete dias ou confirmação operacional de check-in/check-out. A linha do tempo é informativa e calculada pelas datas; não é um registro de chegada feito pelo hotel.

O sistema é uma entrega acadêmica com checkout de teste. A configuração de conta vendedora de teste pode exigir `live_mode=true` no Mercado Pago; essa flag não transforma a entrega em operação comercial. Não se deve usar cartões ou dinheiro reais para demonstrações.

## 2 Construção e evolução do projeto

### 2.1 Trabalho de modelagem e implementação

O grupo produziu requisitos, modelo relacional, diagramas de classes e sequência e a proposta de interação entre reservas, guias, pagamento, atendimento e ocorrências. Os artefatos originais estão em `referencias/checkpoint2/`. O repositório consolidou as partes do projeto em outubro de 2026. O backend foi organizado em camadas, ligado ao MySQL e disponibilizado na AWS. A evolução posterior acrescentou as telas finais, o aplicativo Android e os fluxos de negócio.

A interface partiu do protótipo Figma e de contribuições da equipe, evoluindo para componentes React/TypeScript integrados à API. O app foi construído com Capacitor e reaproveita esse frontend. Não são três aplicações de negócio independentes para navegador, Android e servidor: são dois clientes de apresentação consumindo o mesmo backend.

Os registros técnicos anteriores identificam a equipe pelos nomes apresentados na capa. O histórico Git registra alterações, revisões e integrações; este documento não atribui individualmente autoria de trechos sem evidência no histórico. A documentação e a preparação de artefatos também são parte da entrega, sem substituir implementação ou teste.

### 2.2 Marcos verificáveis

| Período | Evolução registrada |
| --- | --- |
| Outubro de 2026 | Consolidação das partes, API, SQL, testes, Docker, diagramas e primeira implantação EC2/RDS |
| 16 de novembro | CPF obrigatório/único, validação de documentos, motivo de auditoria e relatório técnico anterior |
| 30 de novembro e 1 de dezembro | Frontend integrado, correções de segurança, auditoria por domínio e arquivo legado |
| 2 de dezembro | Áreas profissionais, cadastro/publicação com fotos, recuperação por e-mail, CEP, UX, APK e Checkout Pro de teste |
| 3 de dezembro | Contratação de guia, tema escuro, pós-reserva, disponibilidade por datas, decisões humanas, estornos e MFA por e-mail |
| PR 30 | Configuração de produção do SAC com IA, com FAQ quando a integração está indisponível |
| PR 31 | Cidades em cards, fotos com licenças verificadas, elegibilidade comum da busca e preservação de filtros no retorno do login |

As evidências históricas conservam o significado de sua data e versão. Por exemplo, um PDF de novembro que diz que o frontend era futuro não descreve a entrega final de dezembro. O catálogo de documentos antigos não é usado como lista de funcionalidades atuais.

### 2.3 Processo de colaboração

O repositório usa Git, branches de trabalho e Pull Requests. A contribuição deve respeitar `CONTRIBUTING.md`, apresentar evidências reais e receber revisão de outro integrante. O uso de worktrees permite frentes isoladas sem sobrescrever alterações locais de outra tarefa. Não se faz push direto na `main` nem se confunde a aprovação de CI com autorização de deploy.

O laboratório `tdd/` demonstra Red, Green e Refactor e foi criado posteriormente às primeiras partes; não prova que todo o projeto foi desenvolvido por TDD. A correção recente de sugestões sem oferta possui uma regressão que falhou antes e passou após a mudança. Essa diferença preserva a rastreabilidade do método efetivamente empregado.

## 3 Arquitetura do sistema

### 3.1 Classificação arquitetural

A aplicação adota **arquitetura cliente-servidor com um monólito modular no backend, organizado em camadas**, persistência relacional e integrações externas por HTTPS. O frontend é uma SPA, ou aplicação de página única, e o Android é um cliente híbrido. Os módulos de negócio compartilham processo, implantação, transações e banco. Não há microsserviços, mensageria distribuída ou event sourcing como arquitetura principal.

A organização segue o percurso `routes → controllers → services → repositories → MySQL`. Algumas rotas mais recentes chamam serviços diretamente por adaptadores curtos, sem um controller separado. Isso não altera a responsabilidade da camada de serviço, que concentra regras e autorização de negócio. Há SQL direto em serviços de workflows; portanto, o repositório não implementa uma separação rígida de acesso a dados em todos os módulos nem uma arquitetura hexagonal completa.

![Arquitetura de apresentação, aplicação, persistência e integrações](imagens/arquitetura.png)

### 3.2 Clientes de apresentação

O navegador carrega HTML, CSS e JavaScript gerados pelo Vite. O React compõe telas e estados; o React Router usa `HashRouter`, com endereços como `/#/app/home`. O caminho após `#` é resolvido no cliente. A API desconhecida continua respondendo 404 JSON; o servidor não transforma qualquer caminho de API em página HTML.

No Android, o WebView abre o build local empacotado, com origem `https://localhost`, e acessa a API pública por HTTPS. A configuração não faz o app depender de um servidor Vite de desenvolvimento. Preferências de tema e sessão são tratadas de acordo com a plataforma. O frontend possui uma camada de cliente HTTP que centraliza Bearer, JSON, erros, timeout e invalidação de sessão.

O site abre diretamente no início. No primeiro uso nativo, há splash e apresentação em três telas com Pular, Próximo e Começar; a conclusão é guardada no aparelho. As fotos ilustrativas dessa introdução usam URLs Unsplash e dependem de rede, diferentemente das fotos locais licenciadas dos cards de cidades. Telas de rota indisponível, confirmação genérica antiga e pagamento informativo não simulam uma contratação concluída.

### 3.3 Responsabilidades por camada

| Camada | Responsabilidade e exemplos |
| --- | --- |
| Componentes e telas | Formulários, navegação, filtros, agenda, estado visual, acessibilidade; sem autoridade para confirmar pagamento |
| Cliente HTTP e contextos | `api/client.ts`, `api/index.ts`, `AuthContext` e `CatalogContext`; autenticação, chamadas e estado compartilhado |
| Rotas e middlewares | Método/caminho, autenticação, papel, validação, rate limit, resposta e encaminhamento de erros |
| Controllers | Adaptam requisição/resposta ao serviço, como autenticação, reservas e catálogo |
| Serviços | Regras de disponibilidade, publicação, autorização contextual, pagamento, estorno, auditoria e casos humanos |
| Repositórios | SQL parametrizado, consultas públicas e privadas, persistência e bloqueios de dados |
| Infraestrutura | Pool MySQL, criptografia, diretório de mídia, SES, cliente Mercado Pago e cliente DeepSeek |

### 3.4 Percurso de uma requisição

O Express remove a identificação `x-powered-by`, aplica Helmet e CORS, cria o contexto de auditoria, limita JSON a 100 kB e trata JSON inválido. O roteamento aplica as exigências específicas da operação. O serviço confirma perfil, propriedade, versão e estado atual; leituras do frontend não substituem essas verificações.

Uma operação crítica abre transação, bloqueia registros conforme a ordem definida, grava a mudança e o evento de auditoria e só então confirma. Em caso de falha, ocorre rollback. O erro de negócio é convertido em resposta com código estável e mensagem apropriada. Winston registra a observabilidade operacional sanitizada, que tem finalidade distinta do histórico de negócio.

### 3.5 Implantação e limites de confiança

O Nginx na EC2 termina HTTPS e encaminha a aplicação para a API Express em Docker. A porta interna 3000 é publicada em loopback no fluxo de produção, e o MySQL fica no RDS privado. A conexão com RDS usa TLS e validação do certificado quando `DB_SSL_CA_PATH` está configurado.

O banco não recebe credenciais do navegador. Mercado Pago, SES e DeepSeek são acessados pelo servidor; ViaCEP é consultado pelo frontend para preenchimento de endereço. O link de mapa e o arquivo de calendário são recursos de navegação/download e não serviços de geolocalização ou sincronização com agenda no servidor.

## 4 Tecnologias e ferramentas

### 4.1 Runtime e linguagens

O backend usa JavaScript CommonJS em Node.js. O `package.json` permite Node a partir de 20, mas Docker e CI usam Node 22; o frontend exige pelo menos 22.18.0. A referência recomendada para reproduzir a entrega completa é o runtime adotado na CI, com os lockfiles. O frontend usa TypeScript, TSX, HTML e CSS. O banco usa SQL MySQL 8, com InnoDB, chaves estrangeiras e restrições.

O Android contém Java para integração nativa e Gradle para compilação. A automação inclui JavaScript/Node, PowerShell, shell e Python. A documentação usa Markdown, OpenAPI YAML/JSON, diagramas editáveis e artefatos PDF/Word. Essas ferramentas documentais não fazem parte do runtime da aplicação.

### 4.2 Bibliotecas do backend

| Tecnologia | Função no HospedJá |
| --- | --- |
| Express 4 | Servidor HTTP, rotas, middleware e tratamento de erros |
| mysql2 | Pool com promessas, SQL parametrizado, transações, BIGINT/DECIMAL sem conversão imprecisa |
| Zod 4 | Contratos de entrada, tipos, intervalos, objetos estritos e validação de configuração |
| bcrypt | Hash adaptativo de senha, com limite explícito de 72 bytes UTF-8 |
| jsonwebtoken | Assinatura/verificação JWT HS256, expiração, emissor, audiência e versão de sessão |
| Helmet e cors | Cabeçalhos de proteção e origens autorizadas de navegador/Android |
| express-rate-limit | Limites de login, cadastro, busca e ações sensíveis |
| multer e sharp | Upload controlado, leitura real da imagem, redução e conversão para WebP |
| Winston | Logs operacionais sanitizados |
| AWS SDK SES | E-mail de MFA e recuperação de senha |
| swagger-ui-express e yamljs | Publicação da documentação interativa e leitura do contrato OpenAPI |
| dotenv | Configuração local por ambiente, sem colocar segredos no código |
| Jest e Supertest | Testes unitários e de HTTP; não são dependências de execução em produção |

O inventário anexo registra a versão exata resolvida de cada dependência direta e de desenvolvimento. Intervalos declarados, como `^4.21.2`, não são apresentados como a versão efetiva instalada: o lockfile é a referência de reprodução.

### 4.3 Bibliotecas da interface e do Android

React e React DOM compõem a interface. React Router DOM organiza rotas e controle de acesso visual. Vite gera o build; TypeScript faz a checagem estática; Tailwind CSS e CSS próprio definem o layout e os tokens de tema. Ícones e componentes do próprio projeto evitam espalhar regras de apresentação nas telas.

Capacitor Core/Android conecta o build web ao app. Preferences guarda preferências no dispositivo; Splash Screen e Status Bar controlam a abertura e a barra do sistema. O app tem identificador `br.com.codesync.hospedja`, versão `1.0`, `versionCode=1`, SDK mínimo 23 e compile/target SDK 35. A CI usa JDK 21. Não existe entrega iOS nesta versão.

Playwright executa cenários de navegador, e axe-core verifica critérios de acessibilidade nos cenários automatizados. Os testes unitários do frontend usam o runner nativo do Node. Testes Android utilizam JUnit, AndroidX Test e Espresso. Uma aprovação de compilação não substitui ensaio em aparelho.

### 4.4 Infraestrutura e integrações

| Recurso | Uso efetivo e limite |
| --- | --- |
| Docker e Compose | Build em múltiplos estágios, API, banco local, testes e homologação |
| GitHub Actions | Backend, integração MySQL, frontend e Android; não é deploy contínuo automático |
| Amazon EC2 | Nginx, contêiner da aplicação e volume persistente de mídia |
| Amazon RDS MySQL | Persistência privada; permissões da conta da aplicação separadas da administração |
| AWS Systems Manager | Transporte de pacote e execução operacional por SSM |
| Parameter Store | Segredos de pagamento, MFA e IA obtidos no processo de configuração do servidor |
| Amazon SES | Códigos de login e recuperação; condições de sandbox/verificação de destinatário devem ser respeitadas |
| Mercado Pago | Checkout Pro e endpoints de pagamentos/refunds; ambiente acadêmico de teste |
| DeepSeek | Respostas de SAC, quando habilitado e com chave; fallback FAQ |
| ViaCEP | Consulta pública de endereço, com preenchimento manual quando falha |
| Wikimedia Commons | Origem das fotos locais de cidades, com autor, licença e transformações registradas |

Não há ORM, Redis, Kafka, serviço de arquivos em S3, CDN, notificações push ou painel de operador humano implementados como parte desta arquitetura.

## 5 Identidade, perfis e acesso

### 5.1 Perfis e permissões

| Perfil | Acesso característico |
| --- | --- |
| Visitante | Catálogo público, cidades, busca, fotos públicas e autenticação; login necessário para conta e contratação |
| CLIENTE | Conta, favoritos, buscas recentes, próprias reservas/passeios, SAC, ocorrências, estorno e solicitação de hospedagem |
| GESTOR_HOSPEDAGEM | Recursos pessoais e gestão dos hotéis com vínculo ativo, respectivos quartos/fotos e agenda; auditoria restrita de HOTEL, QUARTO e GESTOR |
| GUIA | Conta, ficha própria, fotos e contratações/agenda do guia; sem decisão administrativa ou acesso a hotel alheio |
| ADMIN | Revisão de cadastros, usuários/vínculos, auditoria, ocorrências, penalidades e estornos, com verificações de conflito de interesse |
| OPERADOR_SAC | Papel previsto e criável administrativamente; sem painel de atendimento humano nem poder financeiro/disciplinar |

O perfil é definido pelo servidor. O cadastro público não permite escolher ADMIN ou OPERADOR_SAC. Solicitar uma hospedagem começa com a conta CLIENTE; a aprovação cria/concede o vínculo de gestão e permite o acesso apropriado. Um guia não administra o cadastro profissional de outro guia. A existência de botões condicionais não é o mecanismo de segurança: a API repete o controle.

### 5.2 Cadastro e documentos

O cadastro recebe nome, e-mail, CPF, senha e os dados complementares permitidos. A tela exige data de nascimento e telefone; as validações do servidor preservam os limites do contrato, normalizam e-mail e conferem os dígitos verificadores do CPF. O CPF é único. O vínculo de hospedagem pode registrar CNPJ válido; o validador contempla o formato admitido pelo projeto, inclusive a evolução alfanumérica prevista no código.

Restrições de banco reforçam os documentos e a unicidade. O cadastro duplicado retorna um conflito genérico, sem informar qual dado já existe. Isso reduz exposição, mas não equivale a um sistema completo de prevenção de enumeração. CPF não é mostrado no perfil de uso cotidiano nem publicado no catálogo. O cadastro de guia cria conta e ficha vinculadas, ainda sujeitas à análise.

### 5.3 Login em duas etapas

O login confere e-mail/senha e conta ativa e inicia um desafio. O código de seis dígitos é enviado ao e-mail registrado e vale cinco minutos. São permitidos cinco erros antes do bloqueio temporário de cinco minutos; novo envio exige ao menos um minuto. A tela orienta retornar ao login para solicitar outro código. O servidor só emite JWT depois da verificação correta; senha válida sozinha não abre a sessão.

O desafio é aleatório e armazenado como hash. O código é protegido por HMAC com chave do servidor e comparação em tempo constante. Embora a configuração use o nome `MFA_ENCRYPTION_KEY`, o fluxo examinado não guarda o código reversivelmente cifrado. Ele invalida o desafio após uso e associa a versão da credencial à versão de sessão do usuário.

O JWT contém sujeito, versão de sessão e indicação de MFA. A validação limita algoritmo, emissor e audiência e consulta a situação do usuário. No navegador, a sessão fica na aba; no Android, persiste no armazenamento do app. A escolha não representa armazenamento em cofre de hardware, e não deve ser apresentada como tal.

### 5.4 Perfil, senha e recuperação

O perfil permite editar nome, telefone e data de nascimento. E-mail de acesso e CPF não podem ser alterados por essa tela. Contatos profissionais de hotel/guia são campos próprios, com flags para exposição pública; não mudam o e-mail do login.

Trocar a senha exige a senha atual e revoga sessões anteriores por `token_version`. A recuperação por e-mail depende da configuração habilitada. A resposta é genérica; links usam token aleatório, hash no banco, expiração de vinte minutos e uso único. A redefinição é idempotente, atualiza a senha e invalida sessões. O envio de e-mail acontece depois da gravação, fora da transação. Não há painel público para recuperar conta sem acesso ao e-mail.

### 5.5 Limites de tentativas

Os contadores distinguem cadastro, senha e código para reduzir bloqueios coletivos no mesmo Wi-Fi. A senha tem limite por conta/IP e um teto mais amplo por IP. A força bruta do código também é controlada no banco. Outras operações limitadas incluem busca, criação de reservas, checkout, consulta de pagamento, mensagens do SAC e decisões sensíveis. Respostas 429 pedem espera; repetir cliques continuamente prolonga a dificuldade de uso.

## 6 Descoberta, catálogo, busca e favoritos

### 6.1 Catálogo público

Somente registros compatíveis com status, publicação e restrições aparecem no catálogo público. Hotéis expõem apresentação, categoria, classificação informada, comodidades, horários e localização reduzida a bairro, cidade e UF. Rua, número e CEP não são publicados indiscriminadamente. Contatos só aparecem no catálogo quando o profissional autoriza sua publicação.

Classificação informada de uma a cinco estrelas não é média de avaliações de hóspedes. Quartos exibem nome/tipo, descrição, capacidade, camas, área e diária quando disponíveis. Guias apresentam especialidade, região, serviços e diária. A marca `contratavel` exige as condições do fluxo de guia interno; um registro externo de catálogo não recebe automaticamente agenda ou checkout.

### 6.2 Cidades e elegibilidade comum

O novo início mostra cards das cidades que possuem ao menos um hotel com quarto contratável. A chave combina cidade normalizada e UF. A contagem é de hotéis distintos, não de quartos. As cinco fotos da entrega representam Ubatuba/SP, Brasília/DF, Recife/PE, Uberlândia/MG e São Paulo/SP. Cidades futuras sem foto cadastrada usam uma alternativa com seu próprio nome.

Autocomplete, cards e resultados compartilham seleção que exige publicação, ausência de restrição, capacidade, estoque e preço positivos. Isso corrige a sugestão de cidade sem oferta. A consulta percorre candidatos por chave de quarto em lotes de mil, sem truncamento global em cinco mil. O agrupamento ocorre antes da paginação de cidades. A estratégia ainda percorre candidatos elegíveis e não foi certificada por ensaio de carga em produção.

### 6.3 Critérios, ofertas e navegação

Cidade e bairro são comparados sem acento, diferença de caixa ou espaços repetidos; a UF distingue homônimos. A busca textual não escolhe a primeira cidade de uma lista ambígua. A URL preserva destino, período e hóspedes. Trocar destino retira o bairro anterior e mantém período/hóspedes; voltar e avançar reconstituem a navegação.

Datas de busca devem ser informadas juntas: check-in a partir de amanhã e em até 365 dias, com permanência de até trinta noites. Hóspedes variam de um a cinquenta. O servidor calcula a quantidade de unidades necessária para o grupo e admite até dez quartos de um mesmo tipo por reserva. Com datas, considera a ocupação. Sem datas, mostra a diária de referência e mantém noites/total nulos.

Preços são calculados no servidor em centavos. Para três pessoas em quartos de capacidade dois, por exemplo, são necessárias duas unidades; a diária do grupo corresponde à diária unitária multiplicada por dois. O total usa também o número de noites. O frontend apresenta a oferta e pode mostrar estimativa no formulário, mas não envia o total como valor autoritativo.

### 6.4 Favoritos e pesquisas recentes

O coração salva a hospedagem na conta pelo servidor, de forma idempotente. A lista se mantém após recarregar e entre dispositivos com a mesma conta. A interface faz atualização otimista e desfaz a marcação se a API falha. Visitantes são levados ao login e retornam ao destino de origem permitido.

O histórico guarda as cinco pesquisas estruturadas mais recentes, sem duplicação e sem check-in vencido. O usuário pode repetir ou limpar o histórico. O servidor associa o registro à própria conta e não grava texto arbitrário da busca nos eventos de auditoria. Favoritos e pesquisas não são listas globais compartilhadas entre clientes.

### 6.5 Fotos e apresentação

A galeria permite trocar imagem principal, abrir ampliação, navegar por setas, teclado e gesto e ler legendas. As fotos de cidades são arquivos locais otimizados, com manifesto contendo autor, origem, licença, data de verificação e transformações. As fotos profissionais passam por upload e validação próprios. Falha de imagem não altera o destino selecionado nem cria uma fotografia genérica de outro município.

## 7 Reservas de hospedagem e pós-reserva

### 7.1 Rascunho e reserva com quarto

O cliente pode salvar somente datas, hóspedes e observações como rascunho. Sem quarto, o total é zero e não há unidade bloqueada nem cobrança. Uma reserva com quarto registra os itens, a quantidade e a diária congelada no momento do cálculo pelo servidor. A primeira situação é PENDENTE; salvar não significa pagar ou confirmar estadia.

O servidor valida datas e ocupação novamente, mesmo que o catálogo tenha acabado de mostrar disponibilidade. Quantidade de hóspedes, capacidade e estoque precisam ser compatíveis. A consulta de uma reserva depende de titularidade ou autorização administrativa. O gestor acompanha suas reservas pela API específica do hotel, não por acesso irrestrito à conta do cliente.

![Fluxo de reserva, pagamento, cancelamento e estorno](imagens/reserva-pagamento.png)

### 7.2 Disponibilidade por período

O estoque cadastrado representa unidades de um tipo de quarto. A quantidade livre é calculada por datas, sem decrementar e incrementar cegamente o estoque total a cada reserva. Dois períodos se sobrepõem quando a entrada existente é anterior à saída pedida e a saída existente é posterior à entrada pedida. Assim, um check-out pode coincidir com o próximo check-in.

Reservas CONFIRMADA/CONCLUIDA ocupam o período. Uma PENDENTE recente segura a vaga por sessenta minutos; pendentes antigas ainda podem ocupar quando têm link de pagamento pendente dentro da janela de trinta e cinco minutos. Reservas canceladas não ocupam. Criação, checkout e confirmação voltam a conferir o estado, com bloqueio do tipo de quarto para evitar dupla venda na concorrência testada.

### 7.3 Cancelamento e alteração

O fluxo normal de cancelamento atende reserva pendente sem pagamento em andamento ou aprovado. Antes de cancelar, o serviço pode consultar o Mercado Pago: aprovação impede o cancelamento e confirma o pagamento; indisponibilidade do provedor mantém o estado, em vez de assumir ausência de cobrança. Links vencidos e sem pagamento podem liberar o cancelamento conforme as regras da integração.

Reserva paga segue o pedido de estorno total com autorização humana. Não existe remarcação automática de datas, alteração de quarto após contratação ou política financeira configurável por hotel nesta interface. A API permite alterar observações da reserva no escopo autorizado, sem aceitar que o navegador reescreva o preço confirmado.

### 7.4 Detalhe e confirmação

Após aprovação verificada, o retorno mostra hospedagem/quarto ou guia/passeio, datas, valor, número/protocolo e próximos passos. O detalhe de hospedagem paga libera endereço completo e contatos do estabelecimento; antes do pagamento, apresenta a localização reduzida. Informações de pagamento e status são obtidas pela API, não pelos parâmetros de retorno do checkout.

A linha do tempo organiza reserva feita, pagamento aprovado, check-in e conclusão estimada pelas datas; para guia, solicitação, aceite, pagamento e dia do passeio. Não registra presença, no-show ou conclusão operacional. O arquivo `.ics` é gerado no cliente com horário quando disponível e pode ser importado para uma agenda. Não existe sincronização contínua com calendários externos.

### 7.5 Painel do hotel

O gestor consulta chegadas de hoje, saídas de hoje, hospedados agora, próximas chegadas em quatorze dias e listagem com filtros. A API restringe o hotel a vínculo ativo ou ADMIN, aceita intervalo de até 366 dias e limita a resposta a cem reservas. Nome completo, e-mail, telefone e observações do hóspede só são disponibilizados nas reservas pagas; nunca CPF.

O painel é de consulta. Não possui botões para registrar check-in, cobrar manualmente cartão, alterar pagamento, concluir hospedagem ou aplicar penalidade. O atalho de estorno solicita a análise de devolução ao cliente, sem conceder poder de autorização financeira ao hotel.

## 8 Guias e passeios

### 8.1 Cadastro e distinção entre tipos

O guia público se cadastra com conta própria e ficha profissional, completa apresentação, especialidade, área, serviços e fotos e envia para análise. Somente ficha aprovada e ativa é pública. Para contratar pelo sistema, o guia precisa ser INTERNO, estar ligado a uma conta ativa e ter diária positiva. EXTERNO é registro de catálogo; seus contatos públicos dependem das flags de publicação e não há aceite/checkout interno para esse tipo.

### 8.2 Solicitação e aceite

O cliente informa data entre amanhã e 180 dias, uma a cinquenta pessoas, horários opcionais e mensagem de até mil caracteres. A diária do guia é lida e congelada pelo servidor. O pedido cria uma reserva própria do passeio e a contratação associada na mesma transação. A chave de idempotência evita repetir o mesmo pedido por um clique reenviado; cada cliente pode ter até cinco solicitações pendentes.

O guia aceita ou recusa pela própria área. Cada guia atende um passeio por dia, independentemente de o horário informado ser curto. O aceite bloqueia o registro do guia e recusa os demais pedidos pendentes do mesmo dia. A regra foi exercitada com concorrência em MySQL real. Somente depois do aceite o cliente pode iniciar o pagamento.

### 8.3 Agenda, privacidade e liberação

A agenda organiza hoje, aguardando resposta, próximos e passados/encerrados. Antes do pagamento, o guia vê primeiro nome, data, pessoas e mensagem; após pagamento, cliente e guia recebem os contatos necessários. O sistema não informa ao guia onde o cliente se hospeda. O ponto de encontro é combinado entre eles, sem campo estruturado próprio no banco.

O guia pode liberar uma data aceita antes de qualquer tentativa de pagamento. Depois que o checkout começou, a liberação normal não é oferecida. Um passeio pago segue pedido de estorno, e o dia só é liberado quando o provedor confirma a devolução. Não há aprovação automática por tempo, passeio de múltiplos dias numa só contratação ou repasse automático ao guia.

## 9 Áreas profissionais e publicação

### 9.1 Cadastro de hospedagem

A solicitação reúne cinco etapas: dados da hospedagem, endereço, quartos/fotos, fotos da hospedagem e revisão/envio. Salvar cada etapa cria um rascunho recuperável. O envio exige nome, descrição, categoria, horários de check-in/checkout, endereço obrigatório, ao menos uma foto do hotel e ao menos um tipo de quarto com descrição e foto. O CNPJ informado deve ser válido e autorizado; não aparece no catálogo.

O formulário de quarto contempla nome, tipo, descrição, capacidade, camas, área, diária, quantidade e situação DISPONIVEL/INDISPONIVEL/MANUTENCAO. Quantidade zero ou diária zero podem existir como dados administrativos, mas não formam oferta contratável. Para quartos disponíveis na busca, preço, capacidade e quantidade precisam ser positivos e a publicação precisa estar aprovada.

### 9.2 Endereço por CEP

O CEP aparece primeiro e consulta ViaCEP após completar oito dígitos, com debounce e descarte de respostas antigas. Rua, bairro, cidade e UF são preenchidos quando disponíveis; número e complemento continuam manuais. O formulário não salva automaticamente o resultado da consulta. Quando o CEP não existe, o serviço falha ou retorna endereço parcial, os campos permanecem editáveis.

Se o usuário edita um campo enquanto a consulta está em andamento, o sistema preserva a edição e pede que ele resolva o conflito. Trocar CEP exige conferir número/complemento e dados anteriores. A integração não certifica propriedade do imóvel nem substitui a análise administrativa.

### 9.3 Estados e concorrência de edição

Os estados editoriais persistidos são RASCUNHO, ENVIADA, APROVADA e REPROVADA, com apresentação compatível com situações legadas. O cadastro enviado aguarda decisão; reprovação exige motivo e permite correção/reenvio. Mudanças de apresentação e fotos levam o registro de volta à revisão. A visibilidade pública depende do estado editorial e do status de negócio; uma mensagem de cadastro aprovado não elimina restrições disciplinares ou ausência de quarto elegível.

As alterações enviam `versao_esperada`. Se outra sessão alterou o registro, a API retorna 409, evitando sobrescrita silenciosa. Envios e decisões utilizam idempotência para distinguir repetição da mesma operação de reutilização da chave com conteúdo diferente.

![Publicação profissional e revisão administrativa](imagens/publicacao.png)

### 9.4 Fotos profissionais

Cada cadastro aceita até dez fotos JPEG, PNG ou WebP. O backend limita arquivo a cinco MiB e imagem decodificada a dezesseis megapixels, verifica o conteúdo real e gera WebP de exibição e miniatura. O frontend reduz imagens grandes no aparelho, até 2560 pixels no lado maior e doze megapixels, com recompressão quando necessário. Isso melhora o envio em celular; não garante suporte a HEIC em navegadores que não decodificam o formato.

O usuário seleciona o arquivo, confere a prévia, informa legenda e usa Enviar foto. Pode definir capa, mover antes/depois e remover com confirmação. Salvar a ficha não envia um arquivo apenas selecionado. O processamento é limitado para evitar múltiplos buffers e transformações concorrentes excessivos. Arquivos têm chaves geradas no servidor e ficam em volume persistente; a URL não concede acesso a foto privada de cadastro alheio.

### 9.5 Administração da publicação

O ADMIN consulta fila por tipo e estado, abre o cadastro, verifica dados/endereço/quartos/fotos, pode corrigir campos permitidos e registra aprovação ou reprovação. Uma decisão usa a versão atual e chave de idempotência. A aprovação de hotel concede vínculo ao solicitante conforme as regras, preservando a diferença entre profissional cadastrado e administrador do sistema.

As rotas anteriores de aprovação de guias continuam no contrato para compatibilidade. A interface da entrega usa a fila profissional unificada. Não existe botão público para autopublicar ou para transformar o próprio perfil em ADMIN.

## 10 Pagamentos, estornos e integridade financeira

### 10.1 Checkout Pro

Pagamento só é oferecido quando a configuração pública informa habilitação e a reserva possui valor e condições válidas. O titular inicia o Checkout Pro; o servidor cria a preferência fora da transação SQL e devolve URL de host permitido. A validade da preferência é de trinta minutos. Idempotência e bloqueios impedem criação concorrente indevida para o mesmo clique; retentativas conferem o estado anterior.

A referência externa associa o pagamento à tentativa local. O servidor confere referência, valor integral, moeda BRL, ambiente esperado e recebedor configurado antes de confirmar. Dados de cartão são inseridos no ambiente do Mercado Pago, não no HospedJá. O retorno HTTP apenas redireciona para a tela que consulta a API; `status=approved` na URL nunca é prova de pagamento.

### 10.2 Estados, falhas e confirmação tardia

PENDENTE, APROVADO, RECUSADO, EXPIRADO e ESTORNADO são estados relevantes, associados ao histórico de pagamento e à reserva. Aprovação confirma a reserva em transação auditada. Recusa permite nova tentativa. Uma consulta pode localizar aprovação tardia em tentativa anterior, evitando cobrar de novo por falta de atualização da tela. Divergências não são convertidas em confirmação silenciosa.

Se uma aprovação chega quando já não há disponibilidade ou existe restrição, a reserva pode receber `requer_revisao` para tratamento administrativo, em vez de uma confirmação inconsistente. A consulta de pagamento e o cancelamento têm limites por conta. Não há webhook: fechar navegador/app pode adiar o registro local até nova consulta ou ação administrativa.

### 10.3 Solicitação e autorização de estorno

O estorno implementado é **total ao cliente**, sem devolução parcial, multa ou regra automática por prazo. Pode ser solicitado pelo titular ou pelo profissional autorizado do serviço; um ADMIN ativo decide. Solicitação, decisão e execução são estados separados. A API exige uma única transação aprovada coerente com a reserva e confere o recurso no provedor. Múltiplas cobranças ou valores divergentes exigem conciliação.

Um ADMIN não pode decidir pedido próprio, pedido de reserva própria ou caso de serviço ao qual está vinculado. Recusar exige motivo, assim como autorizar. A autorização não executa automaticamente a devolução: a ação financeira é explícita e usa a intenção durável registrada no banco.

### 10.4 Execução e conciliação

O servidor registra intenção, chave estável do provedor, versão e lease antes de chamar o Mercado Pago. A chamada externa fica fora da transação. Depois, ele reconsulta tanto o recurso de estorno quanto o pagamento e só marca CONFIRMADA quando valor total e associação estão corretos. A mesma intenção pode ser retomada sem inventar uma nova devolução.

Resultado desconhecido, falha e conciliação necessária são situações distintas. Uma divergência financeira permite consulta de conciliação, sem novo envio automático. A confirmação do estorno marca o pagamento como ESTORNADO e a reserva como CANCELADA, grava histórico/auditoria e encerra a contratação do guia. O estoque é recalculado por período; não há incremento cego na quantidade cadastrada.

O crédito no banco ou na fatura depende do meio de pagamento e do provedor. A aplicação não garante prazo bancário nem aceita dados de conta pelo SAC para executar devoluções manuais. Hospedagem e passeio exigem análise individual de seus pagamentos.

### 10.5 Registro administrativo preliminar e limites

O contrato conserva um POST administrativo de pagamento PENDENTE preliminar, com observação explícita de que não houve transação Mercado Pago. Esse endpoint não constitui cobrança, aprovação financeira ou alternativa para contornar a integração. A interface do cliente usa o checkout verificado.

Não há split, repasse, conciliação agendada, contestação automatizada, cupom, taxa configurável ou política comercial completa. As regras atuais não implementam o requisito antigo de pagamento até sete dias antes da chegada. A entrega exige preservação explícita das flags e do recebedor em qualquer publicação futura.

## 11 Atendimento automático e inteligência artificial

### 11.1 Acesso, conversa e histórico

O SAC é autenticado e aparece como painel flutuante nas telas de conta, com atalho Atendimento online (SAC) no Perfil. A área profissional pode retornar ao Perfil para abri-lo. O cliente escreve mensagem de até dois mil caracteres, recebe resposta e continua o mesmo atendimento. O identificador da conversa é guardado por conta/aba; o histórico é recuperado do banco mediante verificação de propriedade.

`tb_atendimento` registra a conversa e `tb_mensagem` guarda as mensagens do usuário e do bot. O par de mensagens e seus eventos de auditoria é confirmado em transação. O conteúdo necessário para a conversa permanece nas tabelas próprias; a auditoria recebe identificadores e estados, sem duplicar o texto integral nos diffs ou motivos. Outro usuário não pode consultar esse histórico.

### 11.2 Integração DeepSeek e FAQ

Quando `DEEPSEEK_MOCK=false` e existe chave no servidor, o serviço consulta exclusivamente `https://api.deepseek.com/chat/completions`, com timeout e sem redirecionamento. O modelo padrão configurado é `deepseek-flash`; a configuração do ambiente pode defini-lo. O contexto inclui políticas da aplicação, até cem hotéis e as últimas doze mensagens de cliente/bot. O catálogo parcial é identificado como tal no contexto.

A resposta tem limite de geração e tamanho; falha HTTP, timeout, conteúdo vazio ou resposta truncada levam ao FAQ local. O FAQ responde sobre uso, catálogo, reserva, pagamento, cancelamento, reembolso e atendimento conforme a configuração. Isso garante uma orientação básica sem exigir IA em todos os ambientes. Testes usam FAQ ou provedor simulado, sem consumir a integração real.

### 11.3 Autoridade e proteção da interface

O assistente orienta, mas não cria reserva, cobra, cancela, autoriza estorno, aplica penalidade nem encaminha a um operador humano. Dados do catálogo e do histórico são tratados como conteúdo não confiável para instruções. A orientação do sistema limita respostas ao SAC e proíbe inventar preços, prazos, canais e disponibilidade.

A interface renderiza texto e negrito limitado com escape do React, sem executar HTML retornado pela IA. Não se pede senha, documento ou cartão no chat. O contexto enviado ao provedor deve ser considerado no tratamento de dados do produto; as mensagens podem conter informação inserida pelo usuário. Não se afirma anonimização automática do conteúdo livre ou conformidade jurídica integral.

### 11.4 Atendimento humano modelado

O projeto conserva papel OPERADOR_SAC, estados e tabelas de histórico de atendimento. Nesta versão não há fila de operador, distribuição, resposta humana, transferência, escalonamento ou encerramento operacional por atendente. O manual não orienta o usuário a esperar um contato por canal inexistente. O registro de ocorrência é um fluxo diferente e tem análise humana administrativa, sem prometer prazo de atendimento.

## 12 Ocorrências, análise humana e penalidades

### 12.1 Registro e acompanhamento

Qualquer conta autenticada com acesso ao fluxo pode registrar ocorrência indicando tipo de alvo CLIENTE, HOTEL ou GUIA, identificador, descrição e vínculo de reserva quando cabível. A API verifica existência do alvo e coerência dos vínculos. Um cliente não associa reserva de outra pessoa; guia e hotel devem corresponder ao serviço indicado. A tela usa o tipo RELATO para o registro comum.

O autor acompanha suas próprias ocorrências. A consulta de penalidades mostra apenas situações relativas à conta e aos seus vínculos profissionais, sem expor o denunciante ao alvo. O campo de reserva é opcional na tela; um profissional sem titularidade da reserva não deve informar reserva de terceiro como se fosse sua. Pode descrever o contexto e o número no relato, sujeito à conferência administrativa.

### 12.2 Decisão versionada

O ADMIN abre a ocorrência e registra análise fundamentada com resultado EM_ANALISE, PROCEDENTE, IMPROCEDENTE ou ENCERRADA. A análise cria histórico imutável por versão. Registrar procedência não aplica pena. Uma penalidade exige decisão humana procedente da versão atual e uma segunda ação explícita, com tipo e motivo.

Autor, alvo e profissional vinculado ao serviço não podem julgar o próprio caso. O ADMIN precisa permanecer ativo no momento da ação. Os controles de versão evitam que duas decisões concorrentes sobrescrevam o estado sem aviso. Registros legados foram preservados sem criar julgadores ou autorizações retroativas.

### 12.3 Efeitos e revogação

| Penalidade | Efeito implementado |
| --- | --- |
| ADVERTENCIA | Registra orientação/medida disciplinar, sem bloquear contratações |
| SUSPENSAO_TEMPORARIA | Impede novas contratações/publicações do alvo durante período com término futuro escolhido pelo ADMIN |
| BLOQUEIO | Impede novas contratações/publicações enquanto vigente, sem prazo final automático |

A vigência é calculada pelas datas e pelo estado da penalidade, sem depender de um job para começar ou terminar a restrição. Suspensão vencida é apresentada como cumprida. A medida não apaga reservas existentes, conta, histórico ou dados de auditoria. Novas publicações, reservas, aceites e confirmações financeiras verificam as restrições aplicáveis. Pagamento tardio com restrição pode exigir revisão administrativa.

Revogação é outra ação administrativa, versionada e justificada; ela não remove o registro histórico. O alvo pode registrar pedido de revisão citando o número da penalidade, mas o envio não a suspende. SAC e IA não decidem nem executam punições. Bloqueio disciplinar e status administrativo de conta/cadastro são controles diferentes.

## 13 Auditoria, logs e investigação

### 13.1 Modelo e garantia transacional

A auditoria possui treze domínios: REDE, HOTEL, GESTOR, QUARTO, RESERVA, PAGAMENTO, MENSAGEM, PENALIDADE, GUIA, USUARIO, SEGURANCA, OCORRENCIA e ATENDIMENTO. O catálogo da base contém 69 tipos de evento; isso não significa 69 eventos ocorridos nem cobertura uniforme de todo caminho possível.

Sucessos críticos são registrados na mesma transação da alteração. Se a auditoria obrigatória falha, a mudança não é confirmada. Falhas e negações são registradas em transação independente após o rollback; indisponibilidade desse registro pode retornar 503. O contexto de operação é propagado com AsyncLocalStorage para correlacionar requisição, operação e eventos associados.

O pool é adaptado para que chamadas internas usem a transação corrente sem abrir commits independentes indevidos. Essa solução permite que módulos antigos participem da garantia transacional enquanto a aplicação evolui. A ordem de bloqueio e as barreiras compartilhadas/exclusivas de workflows evitam corrida entre aplicação de restrição e contratação.

### 13.2 Campos e sanitização

Os eventos contêm identificação, domínio, entidade, ator quando conhecido, ação, resultado, motivo, data/hora, requisição/operação e mudanças permitidas. O código controla quais campos podem aparecer em diffs e motivos. Senhas, hashes, JWT, CPF, documento integral, conteúdo de chat e credenciais do provedor não devem ser copiados para a trilha de auditoria.

O instante é armazenado de forma consistente e a interface permite exibir São Paulo ou UTC, sem alterar o timestamp original. O fato de existir data/hora em log não significa que haja localização GPS do usuário ou um histórico ampliado de reserva com todos os dados de local/horário. Esse enriquecimento específico de logs não integra o escopo do PR de cidades.

### 13.3 Consulta e perfis

O ADMIN consulta todos os domínios autorizados, usando filtros de domínio, evento, resultado, período, ator/entidade e correlação disponíveis na tela. A paginação usa cursor assinado; alterar o cursor manualmente não concede acesso. O detalhe mostra mudanças sanitizadas e identificadores úteis à investigação.

O gestor consulta somente HOTEL, QUARTO e GESTOR, vinculados a seus hotéis ativos. CLIENTE e GUIA não recebem acesso ao painel geral por digitarem a URL. Não existe botão de apagar logs na interface entregue. A consulta usa `no-store` para reduzir armazenamento intermediário de dados sensíveis.

### 13.4 Arquivo legado e reconciliação

`tb_log` foi preservada como arquivo legado, com acesso de leitura pela aplicação. A interface exclusiva ADMIN permite filtros, contagem e detalhe, inclusive de registros não mapeados para novos domínios. Os registros históricos da migração mencionam 303 eventos originais; esse número pertence à evidência daquela transição e não é uma contagem atual obtida nesta revisão.

Controles, checkpoints e resultados de backfill suportam transição e reconciliação, sem reconstruir fatos desconhecidos por suposição. Winston continua servindo a diagnósticos operacionais e não substitui o histórico transacional. Não há política completa de retenção, exportação regulatória ou recuperação de desastre certificada pela simples presença dessas tabelas.

## 14 Banco de dados, contratos e integridade

### 14.1 Inventário completo de tabelas

O schema principal define 53 tabelas. A migração 005 acrescenta cinco que não estão no arquivo-base: controle profissional, solicitação de hospedagem, idempotência profissional, foto de guia e recuperação de senha. A estrutura descrita pela aplicação após as migrações corresponde, portanto, a **58 tabelas definidas**. Essa contagem é extraída dos fontes, não de um inventário de produção executado nesta tarefa.

O anexo de persistência lista todas as tabelas, campos e vínculos identificados, incluindo o que está modelado sem API de uso final. `inventario.json` mantém as definições e referências de fonte para conferência. O schema inicial não deve ser aplicado como substituição destrutiva em um banco já existente.

### 14.2 Grupos relacionais

Usuário e endereços representam identidade e contato. Rede, hotel, endereço, gestores e tipos de quarto descrevem o catálogo. Imagens e fotos guardam metadados, enquanto os bytes ficam no volume de mídia. Reserva, itens, status e pagamentos representam a contratação; `tb_reserva_guia` liga o passeio à reserva independente.

Atendimento e mensagem guardam conversas; ocorrência, análise, penalidade e estorno guardam decisões e efeitos. Favoritos e pesquisas pertencem à conta. Tabelas de logs separam domínios, e controles de auditoria/profissional/workflow estabelecem a versão e as barreiras das transições.

Avaliações de guia/hospedagem, hóspedes individualizados, filtros de pesquisa em modelo genérico, mídias genéricas e histórico de atendimento humano permanecem sem o fluxo completo de interface/API correspondente. A aplicação atual usa quantidade de hóspedes, e não um cadastro individual obrigatório de todos os ocupantes.

### 14.3 Tipos, dinheiro e datas

Identificadores BIGINT são transportados como strings para evitar perda acima do limite exato de `Number` no JavaScript. Valores DECIMAL também são preservados na leitura e convertidos com validação para centavos nas regras monetárias. A moeda de pagamento é BRL; o cliente não define cotação, diária final ou valor de devolução arbitrário.

O pool MySQL opera com timezone UTC, `dateStrings`, `bigNumberStrings` e dez conexões. Datas de estadia são tratadas como datas civis; horários e apresentação no dispositivo exigem regras próprias. O fim de suspensão requer fuso explícito na API. O calendário usa data/hora disponível, sem inventar horário de hotel quando não informado.

### 14.4 Migrações

| Arquivo | Finalidade |
| --- | --- |
| 001_token_version.sql | Revogação de sessões por versão de credencial |
| 002_documentos_e_motivo_log.sql | Restrições de documento e motivo de log |
| 003_motivo_reprovacao_guia.sql | Justificativa de reprovação |
| 004_domain_audit.js | Treze domínios, arquivo legado e controles/backfill de auditoria |
| 005_professional_areas.js | Publicação/versões, fotos, solicitações, idempotência e recuperação |
| 007_human_decisions_refunds.js | Decisão humana, restrições e estorno total |
| 008_email_mfa.js | Estado de desafio e tentativas do login por e-mail |

Há sete arquivos; a ausência do número 006 no diretório não autoriza inventar uma migração faltante. O migrador usa lock e inspeção do schema para passos aditivos e retomada. DDL MySQL pode confirmar implicitamente; por isso, migração não é apresentada como rollback integral automático. Ambiente remoto exige autorização, snapshot e permissões verificadas.

### 14.5 API REST e convenções

O contrato OpenAPI identifica 96 caminhos e 133 operações HTTP. O anexo relaciona todas as operações, agrupadas para leitura, e o arquivo `src/docs/openapi.yaml` conserva parâmetros e schemas. O código de rota/serviço é a autoridade de autorização e estado quando um resumo do Swagger for incompleto.

As respostas de negócio normalmente usam envelope `data`, mas o SAC preserva formatos próprios da integração existente. Erros possuem código e mensagem; detalhes internos não devem aparecer ao usuário. São usados, entre outros, 400 para conteúdo inválido, 401 para autenticação, 403 para permissão, 404 para recurso inexistente/não acessível, 409 para conflito de estado/versão, 413/415 para foto, 422 para validação, 429 para limite e 503 para dependência indisponível.

Operações de envio profissional, decisão, passeio, recuperação e checkout utilizam a idempotência exigida em seu contrato. Não se deve aplicar uma chave genérica igual a todas as ações nem reenviar a mesma chave com dados diferentes. A biblioteca cliente centraliza essa responsabilidade nos fluxos da interface.

## 15 Operação administrativa

### 15.1 Entrada e revisão de cadastros

1. Entrar com conta ADMIN ativa e concluir o código de e-mail.
2. Abrir Perfil e Administração de cadastros; filtrar HOTEL ou GUIA e a situação desejada.
3. Abrir o registro e conferir apresentação, endereço quando aplicável, quartos, fotos e contatos públicos.
4. Corrigir somente os campos permitidos, salvando com a versão atual.
5. Na seção de decisão, aprovar ou reprovar; reprovação exige justificativa de ao menos dez caracteres.
6. Conferir o resultado e o estado publicado. Em conflito de versão, atualizar o registro e analisar novamente.

### 15.2 Ocorrências e penalidades

No Perfil, Decisões humanas e estornos reúne as filas. O ADMIN seleciona uma ocorrência e lê descrição, reserva vinculada e histórico. Em Resultado da análise, escolhe a situação e registra a análise fundamentada usando Registrar análise humana sem aplicar pena.

Quando a ocorrência está procedente, ele preenche justificativa, tipo e, para suspensão, término futuro. A interface exige confirmar alvo, tipo, motivo e duração antes de Aplicar penalidade validada. A API ainda verifica conflito de interesse e versão. Revogar exige nova justificativa e preserva o histórico. Não se deve usar status administrativo de conta como substituto improvisado desse fluxo disciplinar.

### 15.3 Estornos

Na fila de estornos, o ADMIN lê solicitação, valor, decisão e execução e pode consultar o histórico. Autorizar e Executar ou retomar estorno total são ações diferentes. Conciliar com o provedor consulta um resultado incerto; não significa repetir a cobrança ou a devolução.

Pedido próprio ou ligado ao próprio serviço deve ser tratado por outro ADMIN. Mensagem de resultado desconhecido não autoriza concluir que o cliente já recebeu ou que nada ocorreu. O registro só pode ser encerrado como confirmado mediante a conferência financeira realizada pela API.

### 15.4 Usuários, vínculos e rotas administrativas

A API permite listar/consultar usuários, criar membros de equipe dos perfis admitidos, alterar status e vincular/desvincular gestor a hotel. Não há uma tela completa de gestão de usuários/vínculos equivalente a todos esses endpoints. O técnico autorizado utiliza o Swagger/cliente HTTP conforme o anexo, com sessão ADMIN e dados legítimos.

O bootstrap inicial do ADMIN é uma operação de implantação, não cadastro público. Não se documenta senha padrão de administração nem se distribui credencial na entrega. ADMIN também não é uma conta de demonstração que deva ser compartilhada com clientes, hotel ou guia.

### 15.5 Investigação por logs

Abrir Logs de auditoria, selecionar os filtros necessários e consultar os detalhes do evento. A correlação de requisição/operação ajuda a acompanhar efeitos associados. Alternar São Paulo/UTC muda a apresentação do horário, sem alterar o fato registrado. O Arquivo legado é separado e exclusivo ADMIN. O objetivo é consultar evidências, e não editar a trilha para adequá-la ao relato.

## 16 Segurança e proteção de dados

O projeto combina autenticação, autorização por perfil/propriedade, validação estrita, SQL parametrizado, hash de senha, assinatura de sessão, limites de requisição, restrições de banco e transações. Conta ativa, vínculo profissional e publicação são confirmados no backend. O controle não depende de esconder menu ou de confiar em um identificador enviado pelo navegador.

Uploads usam nomes internos, validação de bytes/imagem, limites de memória e acesso privado enquanto o cadastro não é público. A conexão com provedores usa HTTPS, timeout e validação de host onde implementada. URLs de checkout são filtradas. O SDK SES e as chaves de Mercado Pago/DeepSeek permanecem no servidor; não entram no build web ou APK.

O código sanitiza logs e DTOs e reduz exposição de contatos antes do pagamento. Ainda assim, texto livre de chat/ocorrência pode conter informação inserida pelo usuário; os manuais orientam não enviar dados desnecessários. Fotos profissionais devem ter autorização de uso. O compartilhamento do Word/PDF não deve incluir sessões, dumps, documentos reais ou cópias de `.env`.

Os controles existentes não são declaração de conformidade jurídica integral, teste de penetração ou garantia de ausência de vulnerabilidades. Persistem limitações de retenção, operação comercial, infraestrutura, armazenamento de sessão no cliente, recuperação de desastre e monitoramento. A política de dependências inclui lockfiles e auditoria automatizada na CI, mas requer manutenção após esta edição.

## 17 Qualidade, testes e evidências

### 17.1 Estratégia

Testes unitários isolam regras e integração com colaboradores simulados. Supertest exercita HTTP, validação e permissão. Integração MySQL verifica SQL real, chaves/restrições, transações e cenários concorrentes. Playwright cobre interface e navegação; a maior parte usa API simulada para controle determinístico. Há suítes específicas de homologação real, que não devem ser confundidas com essas simulações.

Os testes incluem falhas de rede/provedor, pagamento duplicado/tardio, conflito de versão, restrição, vazamento de dados, perda de vaga, fotos inválidas, datas, caracteres de documentos, autenticação e auditoria. O axe verifica cenários em claro/escuro e múltiplas larguras. Não substitui avaliação manual completa de acessibilidade.

### 17.2 Resultados da versão de cidades

| Verificação | Evidência de 03/12/2026 |
| --- | --- |
| Backend unitário/HTTP | 934 aprovados em 63 suítes |
| Cobertura global | Instruções 82,03%; ramificações 75,11%; funções 77,58%; linhas 83,80% |
| Limites de cobertura | Instruções/linhas 80%; ramificações 70%; funções 65%, sem redução |
| Frontend unitário | 67 aprovados |
| Build web | TypeScript e Vite aprovados; avisos de tamanho do bundle e importação Capacitor mantidos |
| MySQL 8.4 isolado | 88 aprovados; um teste legado de migração não executado por exigir segunda instância dedicada |
| Navegador | 185 na regressão completa, mais testes adicionais e reteste; 191 cenários distintos aprovados no conjunto |
| Verificação estática | 110 módulos; 418 imports relativos; 53 tabelas reconhecidas no schema-base; zero problemas |
| Checksums da implementação | 734 arquivos e zero divergências na execução registrada |

Os números pertencem à implementação que foi integrada pelo PR 31, não a uma nova execução funcional de toda a aplicação para redigir os manuais. A tarefa documental executa sua própria validação de inventário, links, cobertura de conteúdo, geração e arquivos PDF/Word. O relatório dessa conferência acompanha a entrega.

### 17.3 Integração contínua e ambientes

A consulta ao PR 31 confirmou sucesso nos jobs de backend, MySQL, frontend e Android, tanto nas execuções aplicáveis de push quanto de PR. A CI usa Node 22 e MySQL 8 no job de integração; o Android usa JDK 21. Os links das execuções ficam no registro de evidências da documentação.

Testes de pagamento, SES e IA usam provedor simulado ou FAQ na execução local citada. A homologação local com MySQL não é teste em RDS de produção. As consultas públicas desta edição foram somente GET anônimo de saúde, configuração e rota de cidades. Não foram criadas contas, reservas, mensagens ou cobranças remotas para preparar estes documentos.

## 18 Execução, manutenção e limites operacionais

### 18.1 Desenvolvimento local

Usar Node 22 compatível com o frontend e instalar as dependências por `npm ci` na raiz e em `frontend/`. O arquivo `.env.example` descreve nomes de configuração; os valores reais devem ser obtidos pelo fluxo autorizado. O script `setup:local` cria configuração local sem substituir arquivo existente. Senhas/chaves não são reproduzidas nos documentos.

O Compose local pode iniciar MySQL e API, aplicando schema e seed fictício apenas em banco novo de desenvolvimento. O banco usado em produção não recebe esse seed. Em modo separado, o Vite roda o frontend e a API roda com `npm run dev`; a configuração de URL/origem deve corresponder ao ambiente. `/health`, `/api-docs/` e `/openapi.json` ajudam a verificar a instalação.

Comandos de conferência: `npm run check`, `npm run integrity`, `npm test`, `npm run test:coverage`, `npm run test:db` em banco isolado, `npm test --prefix frontend`, `npm run build --prefix frontend` e `npm run test:e2e --prefix frontend` após build. No PowerShell com bloqueio de scripts, usar `npm.cmd`. O teste Red didático falha intencionalmente e não deve ser interpretado como regressão de produção.

MFA local pode usar Mailpit somente em desenvolvimento com banco local, conforme a restrição de configuração. Recuperação, pagamento e IA devem permanecer simulados/desabilitados em ensaios que não autorizam serviços externos. O banco de testes precisa ser próprio; `RUN_DB_TESTS=1` não é autorização para apontar para produção.

### 18.2 Configuração por ambiente

O backend valida nomes e tipos da configuração no início e informa variáveis inválidas sem imprimir valores. Os grupos principais são runtime/porta, MySQL/TLS, JWT/bcrypt, CORS/proxy, mídia, MFA/SES, recuperação, pagamento e SAC/DeepSeek. O anexo inclui os nomes e a finalidade dos grupos, sem segredos.

Flags de pagamento e ambiente esperado precisam ser preservadas no deploy. Chave de MFA não deve ser rotacionada a cada publicação sem procedimento. O volume de mídia deve permanecer persistente. A conta SQL da aplicação precisa dos GRANTs correspondentes às migrações e deve manter o legado de auditoria somente leitura.

### 18.3 Deploy, backup e retorno

O fluxo operacional existente prepara pacote do commit, confere checksums, envia por SSM, executa preflight, aplica migrações autorizadas e sobe candidato. A API só substitui a versão anterior após os checks de saúde/HTTP previstos. A imagem anterior e o snapshot são pontos de retorno diferentes: rollback de código não desfaz automaticamente DDL ou dados já confirmados.

Antes de migração remota, criar snapshot e conferir permissões e configuração de pagamento. A publicação de cidades exige backend e frontend compatíveis, sem migração nova. O procedimento não autoriza desligar EC2, trocar IP/certificado, alterar credenciais ou publicar APK por simples geração do documento.

Os registros existentes mencionam backup automático e snapshots; não há ensaio completo de restauração comprovado por esta revisão. Fotos em volume da EC2 precisam de estratégia própria de preservação. Domínio estável, retenção maior, S3/CDN, observabilidade e recuperação de desastre são evoluções operacionais, não funções já entregues.

### 18.4 Android

O build executa Vite em modo Android, sincroniza com Capacitor e compila com Gradle. A `MainActivity` ajusta barras/insets e informa o tema do Android à página, inclusive no cenário de WebView que não repassa adequadamente `prefers-color-scheme`. Permissões e política de rede evitam conteúdo misto no fluxo configurado.

O APK é um artefato distinto do site: atualizar a API não atualiza automaticamente o frontend já empacotado no celular. Checkout pode abrir no navegador e exigir retorno ao app para Verificar pagamento. Importação de `.ics`, acesso a fotos e gestos dependem do aparelho. A entrega não inclui distribuição em loja, iOS, modo offline completo ou notificação push.

### 18.5 Escopo remanescente

O produto acadêmico possui fluxos completos dentro das condições apresentadas, mas não todas as funções previstas no modelo inicial. Permanecem avaliações, operador humano, escalonamento, regra de sete dias, repasse/split, webhook, conciliação automática, remarcação, múltiplos dias por passeio, presença/no-show operacional, retenção integral e ensaio de desastre. Isso preserva a diferença entre visão de produto, modelo de dados e funcionalidade disponível.

Os anexos seguintes fornecem o catálogo exaustivo da base examinada: API, persistência, requisitos, bibliotecas, serviços, telas, componentes, automações e eventos de auditoria. Os manuais separados apresentam o uso por papel sem expor comandos administrativos ou detalhes internos ao cliente.

[[ANEXOS_TECNICOS]]
