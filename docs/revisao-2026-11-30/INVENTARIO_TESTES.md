# Inventário completo dos testes executados

Data: 30/11/2026, Brasília. Commit: `4bf4939`. PASS = aprovado; FAIL = falha reproduzida.

Execuções repetidas em versões diferentes não são somadas como novos casos. O laboratório RED é deliberadamente incompleto; seus quatro testes falham por projeto.

## Backend — tests/http/admin-guide-approval.http.test.js

| Teste | Resultado |
| --- | --- |
| Administração de aprovação de guias bloqueia acesso sem autenticação | PASS |
| Administração de aprovação de guias bloqueia usuário com perfil 2 (CLIENTE) | PASS |
| Administração de aprovação de guias bloqueia usuário com perfil 3 (GUIA) | PASS |
| Administração de aprovação de guias ADMIN consegue listar guias pendentes | PASS |
| Administração de aprovação de guias ADMIN consegue consultar os detalhes de um guia | PASS |
| Administração de aprovação de guias retorna 404 quando o guia não existe | PASS |
| Administração de aprovação de guias ADMIN consegue aprovar um guia pendente | PASS |
| Administração de aprovação de guias ADMIN consegue reprovar um guia com justificativa | PASS |
| Administração de aprovação de guias não permite reprovação sem justificativa válida | PASS |
| Administração de aprovação de guias não permite decidir novamente um guia já aprovado | PASS |
| Administração de aprovação de guias executa rollback quando ocorre falha na atualização | PASS |

## Backend — tests/http/auth.http.test.js

| Teste | Resultado |
| --- | --- |
| API HTTP (Supertest, repositorio simulado) POST register => 201, sem senha ou hash na resposta | PASS |
| API HTTP (Supertest, repositorio simulado) POST register invalido => 422 | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro duplicado => 409 | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido: undefined | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido: null | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido:  | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido: 11111111111 | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido: 52998224724 | PASS |
| API HTTP (Supertest, repositorio simulado) cadastro recusa CPF invalido: abc52998224725 | PASS |
| API HTTP (Supertest, repositorio simulado) CPF com e sem mascara nao permite segundo cadastro | PASS |
| API HTTP (Supertest, repositorio simulado) login valido retorna JWT e /usuarios/me exige Bearer | PASS |
| API HTTP (Supertest, repositorio simulado) login incorreto => 401 | PASS |
| API HTTP (Supertest, repositorio simulado) login inexistente mantem resposta generica e registra causa especifica | PASS |
| API HTTP (Supertest, repositorio simulado) token alterado => 401 e perfil cliente nao administra usuarios | PASS |
| API HTTP (Supertest, repositorio simulado) login e registro enviam evento de auditoria sem corpo da requisicao | PASS |
| API HTTP (Supertest, repositorio simulado) rota nao encontrada => 404 padronizado | PASS |

## Backend — tests/unit/catalog.service.test.js

| Teste | Resultado |
| --- | --- |
| guia publica omite documento, contato e usuario | PASS |
| admin pode listar inativos | PASS |
| quartos publicos exigem hotel ativo no SQL | PASS |
| hotel inativo oculto para visitante | PASS |
| gestor pode consultar seu hotel inativo | PASS |
| quarto de hotel inativo fica oculto | PASS |
| guia consulta seu cadastro ainda pendente | PASS |
| registro inexistente retorna 404 | PASS |
| gestor nao cria hoteis | PASS |
| gestor nao cria guias | PASS |
| gestor nao cria quarto em hotel alheio | PASS |
| gestor vinculado cria quarto | PASS |
| rejeita vinculo de guia invalido {"tipo_guia":"INTERNO"} | PASS |
| rejeita vinculo de guia invalido {"tipo_guia":"EXTERNO","id_usuario":"3"} | PASS |
| rejeita vinculo de guia invalido {"tipo_guia":"INTERNO","id_usuario":"3"} | PASS |
| admin cria hotel com comodidades JSON | PASS |
| gestor nao altera campo administrativo {"status":"INATIVO"} | PASS |
| gestor nao altera campo administrativo {"id_rede":"7"} | PASS |
| guia nao aprova a si proprio | PASS |
| guia pode atualizar descricao | PASS |
| patch vazio rejeitado | PASS |
| gestor nao desativa hotel | PASS |
| desativacao preserva registro quartos | PASS |
| desativacao preserva registro hoteis | PASS |
| gestor sem vinculo nao altera registro | PASS |

## Backend — tests/http/auth-guide-registration.http.test.js

| Teste | Resultado |
| --- | --- |
| Cadastro de guia pela API HTTP cadastra guia e cria usuário com aprovação pendente | PASS |
| Cadastro de guia pela API HTTP recusa e-mail já cadastrado | PASS |
| Cadastro de guia pela API HTTP recusa CPF já cadastrado | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina tipo_usuario | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina status | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina status_aprovacao | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina id_usuario | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina id_hotel | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina tipo_guia | PASS |
| Cadastro de guia pela API HTTP não permite que o usuário defina valor_diaria | PASS |
| Cadastro de guia pela API HTTP executa rollback quando ocorre falha na criação do guia | PASS |

## Backend — tests/unit/repositories.test.js

| Teste | Resultado |
| --- | --- |
| SQL parametrizado preserva valor com tentativa de injecao | PASS |
| rejeita identificadores SQL arbitrarios | PASS |
| paginacao aplica filtro antes do limite | PASS |
| paginacao insegura nao produz consulta | PASS |
| gravacao parametriza dados | PASS |
| rejeita INSERT vazio e ignora UPDATE vazio | PASS |
| UPDATE e DELETE usam chave parametrizada | PASS |
| consulta inexistente retorna null | PASS |
| perfil publico nao seleciona hash nem versao de sessao | PASS |
| autenticacao seleciona versao de sessao | PASS |
| troca de senha e revogacao ocorrem no mesmo UPDATE condicional | PASS |
| usuarios listados nao expõem hash | PASS |
| usuario pode ser criado e atualizado | PASS |
| vinculo de hotel exige ativo=1 | PASS |
| reserva bloqueada usa executor transacional | PASS |
| lista reservas por escopo {"id_usuario":"1","tipo_usuario":"ADMIN"} | PASS |
| lista reservas por escopo {"id_usuario":"2","tipo_usuario":"CLIENTE"} | PASS |
| status ausente falha explicitamente | PASS |
| status e existencia de pagamento consultados | PASS |

## Backend — tests/unit/occurrence.service.test.js

| Teste | Resultado |
| --- | --- |
| lista somente ocorrencias autorizadas {"id_usuario":"1","tipo_usuario":"ADMIN"} | PASS |
| lista somente ocorrencias autorizadas {"id_usuario":"2","tipo_usuario":"CLIENTE"} | PASS |
| cria ocorrencia com vinculos coerentes | PASS |
| reserva derivada do agendamento de guia tambem exige propriedade | PASS |
| rejeita vinculo invalido tb_guia null | PASS |
| rejeita vinculo invalido tb_reserva_guia null | PASS |
| rejeita vinculo invalido tb_reserva null | PASS |
| rejeita vinculo invalido tb_reserva_guia {"id_reserva":"88","id_guia":"4"} | PASS |
| rejeita vinculo invalido tb_reserva_guia {"id_reserva":"8","id_guia":"99"} | PASS |
| hotel deve pertencer aos itens da reserva | PASS |
| cliente alvo deve corresponder ao dono da reserva | PASS |
| guia deve estar na reserva mesmo sem id_reserva_guia | PASS |
| ocorrencia de terceiro nao pode ser consultada | PASS |
| ocorrencia inexistente retorna 404 | PASS |
| cliente nao revisa ocorrencia | PASS |
| admin revisa ocorrencia aberta | PASS |
| ocorrencia encerrada nao pode ser reaberta | PASS |

## Backend — tests/unit/reservation.service.test.js

| Teste | Resultado |
| --- | --- |
| listagem delega escopo do usuario | PASS |
| leitura recusa reserva de outro cliente | PASS |
| reserva inexistente retorna 404 | PASS |
| admin consulta reserva de outro cliente | PASS |
| cria rascunho e historico atomicamente | PASS |
| data passada nao abre transacao | PASS |
| falha ao criar historico reverte rascunho | PASS |
| edita observacao de rascunho | PASS |
| recusa edicao invalida {} | PASS |
| recusa edicao invalida {"observacoes":"Teste"} | PASS |
| cancela com bloqueio e historico | PASS |
| cancelamento protegido 0 | PASS |
| cancelamento protegido 1 | PASS |
| cancelamento protegido 2 | PASS |
| cancelamento protegido 3 | PASS |

## Backend — tests/unit/auth.service.test.js

| Teste | Resultado |
| --- | --- |
| TDD 2/3: cadastro, login e JWT cadastra CLIENTE com senha hasheada e retorna perfil publico | PASS |
| TDD 2/3: cadastro, login e JWT nega email duplicado (409) | PASS |
| TDD 2/3: cadastro, login e JWT nega CPF duplicado mesmo com outro email | PASS |
| TDD 2/3: cadastro, login e JWT login com senha correta entrega JWT sem hash | PASS |
| TDD 2/3: cadastro, login e JWT login errado retorna 401 generico | PASS |
| TDD 2/3: cadastro, login e JWT nao autentica usuario inativo | PASS |
| TDD 2/3: cadastro, login e JWT troca a senha com verificacao da anterior | PASS |

## Backend — tests/unit/payment.service.test.js

| Teste | Resultado |
| --- | --- |
| pagamento bloqueia e valida reserva dentro da transacao | PASS |
| reserva invalida nao recebe pagamento null | PASS |
| reserva invalida nao recebe pagamento {"status_codigo":"CANCELADA"} | PASS |
| falha de historico reverte pagamento | PASS |
| cliente nao cria pagamento | PASS |
| cliente nao acessa pagamento alheio | PASS |
| pagamento inexistente retorna 404 | PASS |
| cliente nao recebe identificador externo | PASS |
| listagem respeita escopo {"id_usuario":"1","tipo_usuario":"ADMIN"} | PASS |
| listagem respeita escopo {"id_usuario":"2","tipo_usuario":"CLIENTE"} | PASS |

## Backend — tests/http/modules.http.test.js

| Teste | Resultado |
| --- | --- |
| Rotas e permissoes cliente pode criar rascunho pendente validado | PASS |
| Rotas e permissoes nao permite check-out antes do check-in | PASS |
| Rotas e permissoes cliente nao cria pagamento; somente admin cria preliminar | PASS |
| Rotas e permissoes apenas admin revisa ocorrencia | PASS |

## Backend — tests/http/regressions.http.test.js

| Teste | Resultado |
| --- | --- |
| payload excessivo recebe 413 sem erro interno | PASS |
| token de versao anterior e revogado | PASS |
| token atual funciona sem expor versao de sessao | PASS |
| troca de senha registra acao especifica | PASS |
| catalogo limita no SQL depois de filtrar e pagina | PASS |
| erro de intervalo SQL retorna 422 | PASS |
| health e documentos carregam | PASS |

## Backend — tests/unit/management.service.test.js

| Teste | Resultado |
| --- | --- |
| vincula gestor ativo | PASS |
| persiste CNPJ normalizado no vinculo do gestor | PASS |
| omitir CNPJ preserva documento do vinculo existente | PASS |
| hotel inexistente nao recebe gestor | PASS |
| recusa gestor invalido null | PASS |
| recusa gestor invalido {"tipo_usuario":"CLIENTE","status":"ATIVO"} | PASS |
| recusa gestor invalido {"tipo_usuario":"GESTOR_HOSPEDAGEM","status":"INATIVO"} | PASS |
| desvincula sem excluir historico | PASS |
| desvinculo inexistente retorna 404 | PASS |
| usuario inexistente retorna 404 | PASS |
| atualiza perfil proprio | PASS |
| admin aplica status permitido ATIVO | PASS |
| admin aplica status permitido INATIVO | PASS |
| admin aplica status permitido BLOQUEADO | PASS |
| status fora da lista e recusado | PASS |

## Backend — tests/http/frontend.test.js

| Teste | Resultado |
| --- | --- |
| serve HTML sem cache e mantém CSP sem script inline e acesso ao backend na mesma origem | PASS |
| assets possuem cache e URLs inexistentes de API e assets continuam 404 JSON | PASS |
| API pode executar sem build do frontend e POST nunca devolve a página | PASS |

## Backend — tests/unit/documents.test.js

| Teste | Resultado |
| --- | --- |
| aceita CPF com digitos validos: 52998224725 | PASS |
| aceita CPF com digitos validos: 529.982.247-25 | PASS |
| aceita CPF com digitos validos: 01234567890 | PASS |
| aceita CPF com digitos validos: 11144477735 | PASS |
| recusa CPF invalido: null | PASS |
| recusa CPF invalido: undefined | PASS |
| recusa CPF invalido: 52998224725 | PASS |
| recusa CPF invalido:  | PASS |
| recusa CPF invalido: 00000000000 | PASS |
| recusa CPF invalido: 11111111111 | PASS |
| recusa CPF invalido: 99999999999 | PASS |
| recusa CPF invalido: 52998224724 | PASS |
| recusa CPF invalido: 52998224715 | PASS |
| recusa CPF invalido: 5299822472 | PASS |
| recusa CPF invalido: 529982247250 | PASS |
| recusa CPF invalido: abc52998224725 | PASS |
| recusa CPF invalido: 529.982247-25 | PASS |
| aceita CNPJ: 11222333000181 | PASS |
| aceita CNPJ: 11.222.333/0001-81 | PASS |
| aceita CNPJ: 04252011000110 | PASS |
| aceita CNPJ: 00.000.000/E08G-12 | PASS |
| normaliza letras minusculas e mascara do CNPJ | PASS |
| recusa CNPJ invalido: null | PASS |
| recusa CNPJ invalido: undefined | PASS |
| recusa CNPJ invalido: 11222333000181 | PASS |
| recusa CNPJ invalido:  | PASS |
| recusa CNPJ invalido: 00000000000000 | PASS |
| recusa CNPJ invalido: 11111111111111 | PASS |
| recusa CNPJ invalido: 11222333000182 | PASS |
| recusa CNPJ invalido: 11222333000191 | PASS |
| recusa CNPJ invalido: 00.000.000/E08G-13 | PASS |
| recusa CNPJ invalido: 1122233300018 | PASS |
| recusa CNPJ invalido: 112223330001811 | PASS |
| recusa CNPJ invalido: 11.222333/0001-81 | PASS |
| CPF e obrigatorio para clientes e equipe | PASS |
| CNPJ continua opcional, mas quando fornecido precisa ser valido | PASS |

## Backend — tests/http/documents.http.test.js

| Teste | Resultado |
| --- | --- |
| HTTP recusa CNPJ invalido e detalha log: 11222333000182 | PASS |
| HTTP recusa CNPJ invalido e detalha log: 00000000000000 | PASS |
| HTTP recusa CNPJ invalido e detalha log: texto | PASS |
| HTTP recusa CNPJ invalido e detalha log:  | PASS |
| HTTP encaminha CNPJ normalizado para a persistencia | PASS |
| HTTP continua aceitando vinculo sem CNPJ | PASS |

## Backend — tests/unit/audit.service.test.js

| Teste | Resultado |
| --- | --- |
| TDD 4: log seguro salva auditoria na tabela tb_log sem corpo, token ou senha | PASS |
| TDD 4: log seguro falha de escrita e registrada no logger sem derrubar API | PASS |

## Backend — tests/unit/validation.test.js

| Teste | Resultado |
| --- | --- |
| Limites de entrada e senhas UTF-8 rejeita senha acima de 72 bytes: ééééééééééééééééééééééééééééééééééééA | PASS |
| Limites de entrada e senhas UTF-8 rejeita senha acima de 72 bytes: 😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀 | PASS |
| Limites de entrada e senhas UTF-8 aceita limite UTF-8 de 72 bytes | PASS |
| Limites de entrada e senhas UTF-8 rejeita ID fora de BIGINT: 18446744073709551616 | PASS |
| Limites de entrada e senhas UTF-8 rejeita ID fora de BIGINT: 0 | PASS |
| Limites de entrada e senhas UTF-8 rejeita ID fora de BIGINT: abc | PASS |
| Limites de entrada e senhas UTF-8 rejeita ID fora de BIGINT: -1 | PASS |
| Limites de entrada e senhas UTF-8 aceita maior BIGINT UNSIGNED | PASS |
| Limites de entrada e senhas UTF-8 rejeita valores fora dos tipos SQL | PASS |
| Limites de entrada e senhas UTF-8 rejeita paginacao invalida {"limit":0} | PASS |
| Limites de entrada e senhas UTF-8 rejeita paginacao invalida {"limit":101} | PASS |
| Limites de entrada e senhas UTF-8 rejeita paginacao invalida {"offset":-1} | PASS |
| Limites de entrada e senhas UTF-8 rejeita paginacao invalida {"offset":"1 OR 1=1"} | PASS |
| Limites de entrada e senhas UTF-8 normaliza paginacao HTTP | PASS |

## Backend — tests/unit/security.test.js

| Teste | Resultado |
| --- | --- |
| TDD 1: senhas bcrypt e JWT hash difere da senha, bcrypt 10+ e comparacao valida | PASS |
| TDD 1: senhas bcrypt e JWT JWT valido contem somente sub e claims tecnicos, e token adulterado falha | PASS |

## Frontend unitário — 7 casos

- PASS — CPF aceita máscara oficial e zero inicial e rejeita caracteres, repetição e dígitos incorretos (validation.test.mjs)
- PASS — senha corresponde aos limites de caracteres e bytes do backend (validation.test.mjs)
- PASS — rascunhos exigem datas reais, check-in futuro, saída posterior e hóspedes válidos (validation.test.mjs)
- PASS — envia JSON e Bearer, extrai data e não utiliza cookies (client.test.mjs)
- PASS — preserva código e mensagem de conflito sem invalidar sessão (client.test.mjs)
- PASS — sessão expirada invalida o token utilizado, senha atual errada mantém sessão (client.test.mjs)
- PASS — operações 204 não exigem JSON; falhas de rede e HTML não são sucesso (client.test.mjs)

## Frontend no navegador — 10 casos, API simulada

- PASS — cadastro valida CPF e confirmação e envia somente campos permitidos
- PASS — login rejeitado mantém visitante fora e login válido retorna à rota protegida
- PASS — perfil vem da API e edição preserva CPF e e-mail; logout bloqueia acesso
- PASS — catálogo usa registros do serviço, favoritos e detalhes sem avaliações inventadas
- PASS — falha de catálogo oferece nova tentativa sem trocar por dados fictícios
- PASS — cria rascunho pendente no serviço e exige confirmação para cancelar
- PASS — token expirado é removido e a rota protegida pede novo login
- PASS — senha atual errada preserva sessão; sucesso exige novo login
- PASS — rotas futuras não simulam pagamentos, envio de e-mail ou verificação de identidade
- PASS — layout mantém leitura em celular e desktop sem rolagem horizontal

## MySQL real — 16 casos em 8.0.46 e novamente em 8.4.13

- PASS em ambas as versões — health faz SELECT 1 no MySQL
- PASS em ambas as versões — cadastro, login, persistencia bcrypt e auditoria
- PASS em ambas as versões — SQL recusa CPF invalido ou nulo: null
- PASS em ambas as versões — SQL recusa CPF invalido ou nulo: 00000000000
- PASS em ambas as versões — SQL recusa CPF invalido ou nulo: 11111111111
- PASS em ambas as versões — SQL recusa CPF invalido ou nulo: 52998224724
- PASS em ambas as versões — SQL recusa CPF invalido ou nulo: 52998224715
- PASS em ambas as versões — indice UNIQUE impede dois usuarios com o mesmo CPF
- PASS em ambas as versões — SQL recusa alteracao para CPF com digitos errados
- PASS em ambas as versões — SQL valida CNPJ numerico e alfanumerico no INSERT e UPDATE
- PASS em ambas as versões — falha HTTP persiste motivo especifico sem CPF, email ou senha
- PASS em ambas as versões — cancelamento que termina antes da transacao impede pagamento atrasado
- PASS em ambas as versões — pagamento existente impede cancelamento e preserva pendente
- PASS em ambas as versões — ocorrencia nao associa reserva de outro usuario, inclusive via guia
- PASS em ambas as versões — troca de senha revoga JWT, persiste auditoria correta e permite novo login
- PASS em ambas as versões — hotel ativo nao desaparece atras de 100 inativos e paginacao respeita limite

## Integração adicional com navegador, API e MySQL reais — 23 cenários

| Cenário | Resultado |
| --- | --- |
| Banco real: versão, 40 tabelas, chaves estrangeiras e coluna da migração 003 | PASS |
| Imagem real: frontend, assets, CSP, Swagger e health | PASS |
| Login real das contas fictícias CLIENTE e ADMIN do seed | PASS |
| API real: autenticação e permissão administrativas | PASS |
| Navegador real: catálogo do seed e filtro por hospedagem | PASS |
| Navegador real: detalhes da hospedagem e quartos vindos do banco | PASS |
| Navegador → API → MySQL: cadastro de cliente e senha bcrypt persistida | PASS |
| Navegador real: login e edição do perfil persistidos no MySQL | PASS |
| Navegador → API → MySQL: rascunho com histórico e cancelamento | PASS |
| API real: isolamento de reservas entre usuários | PASS |
| Navegador real: troca de senha revoga JWT e persiste nova autenticação | PASS |
| Navegador real: cadastro de guia fica pendente no MySQL e oculto do catálogo | PASS |
| API e MySQL reais: administrador lista guias pendentes com paginação | PASS |
| API e MySQL reais: aprovar guia, impedir nova decisão e publicar perfil na API | PASS |
| Catálogo na mesma sessão: mostrar novo guia após aprovação administrativa | FAIL |
| Catálogo após recarregar: mostrar guia aprovado com dados reais | PASS |
| API e MySQL reais: reprovar outro guia com justificativa e auditoria | PASS |
| Layout real: catálogo, perfil, cadastro de guia e reservas em 320px | PASS |
| Layout real: catálogo, perfil, cadastro de guia e reservas em 390px | PASS |
| Layout real: catálogo, perfil, cadastro de guia e reservas em 1440px | PASS |
| Desktop: navegação principal visível sem precisar rolar a página | FAIL |
| Navegador real: nenhum erro JavaScript de página ou resposta 5xx da API | PASS |
| API real: limite de tentativas de autenticação retorna HTTP 429 | PASS |

As duas falhas são o catálogo desatualizado na mesma sessão e o menu fora do viewport desktop. Aprovação na API e atualização após recarregar passaram.

## Migração de banco anterior e preflight — 4 cenários

| Cenário | Resultado |
| --- | --- |
| Schema anterior não possui motivo_reprovacao | PASS |
| Preflight deve bloquear versão nova quando migração 003 está ausente | FAIL |
| Migração real do schema anterior aplica 003 | PASS |
| Repetir migração é seguro e preflight passa após migrar | PASS |

## Deploy em contêiner temporário — 7 cenários

- PASS — dirty: checkout com alterações
- PASS — build: falha de construção
- PASS — preflight: falha da validação prévia
- PASS — candidate: candidato sem saúde
- PASS — promotion: falha ao promover
- PASS — unhealthy: nova API sem saúde, com rollback
- PASS — success: promoção saudável e versão anterior preservada

## Laboratório TDD — 4 casos em cada etapa

- hash bcrypt: GREEN PASS; REFACTOR PASS; RED FAIL esperado.
- cadastro sem senha exposta: GREEN PASS; REFACTOR PASS; RED FAIL esperado.
- login cria JWT verificável: GREEN PASS; REFACTOR PASS; RED FAIL esperado.
- log sem senha/token: GREEN PASS; REFACTOR PASS; RED FAIL esperado.

## Consultas públicas à AWS — 11 observações

| URL/caminho | HTTP | Observação |
| --- | --- | --- |
| / | 404 | Divergência: frontend ausente |
| /health | 200 | Comportamento observado compatível |
| /api-docs/ | 200 | Comportamento observado compatível |
| /openapi.json | 200 | OpenAPI disponível, sem novo cadastro de guia |
| /api/v1/hoteis | 200 | Lista vazia |
| /api/v1/quartos | 200 | Lista vazia |
| /api/v1/guias | 200 | Lista vazia |
| /api/v1/usuarios/me | 401 | Comportamento observado compatível |
| /api/v1/admin/guias/pendentes | 404 | Divergência: rota nova ausente |
| /api/v1/hoteis?limit=101 | 422 | Comportamento observado compatível |
| HTTP /health | 308 | Comportamento observado compatível |

## Verificações estruturais e de dependências

- PASS: sintaxe dos 44 arquivos do backend.
- PASS: integridade dos 44 módulos, 120 imports e 40 tabelas.
- PASS: TypeScript/Vite local e build Docker da imagem final.
- PASS: npm audit backend de execução e frontend completo, sem vulnerabilidades reportadas.
- PASS no escopo: busca por padrões de segredos em 246 arquivos; não é auditoria do histórico Git.
- FAIL: checksums, 16 divergências em 236 entradas.
- SEM ACESSO: inventário administrativo AWS, sessão expirada.
