"""Anexos completos extraidos do inventario e de descricoes revisadas. Somente local."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/'docs/entrega-final'
data=json.loads((DEST/'inventario.json').read_text(encoding='utf8'))
def safe(text):return str(text).replace('|',r'\|').replace('\n',' ')
def table(headers,rows):return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |',*['| '+' | '.join(safe(cell) for cell in row)+' |' for row in rows]])+'\n\n'
purpose={
'tb_usuario':'Contas, papel, estado, credenciais e versão de sessão.',
'tb_endereco_usuario':'Endereço pessoal modelado; sem edição completa na interface atual.',
'tb_rede_hoteis':'Rede de referência do hotel; sem painel completo de gestão de redes.',
'tb_hotel':'Apresentação, contatos, horários, estado e publicação da hospedagem.',
'tb_endereco':'Endereço comercial do hotel, com divulgação condicionada ao fluxo.',
'tb_admin_hotel':'Vínculo ativo entre conta gestora e hospedagem; não significa ADMIN global.',
'tb_imagem_hospedagem':'Metadados, capa e armazenamento das fotos da hospedagem.',
'tb_tipo_quarto':'Tipos de quarto, capacidade, diária, estoque e publicação.',
'tb_foto_tipo_quarto':'Fotos de cada tipo de quarto.',
'tb_midia_hospedagem':'Mídias genéricas modeladas; sem editor de vídeo/mídia geral na entrega.',
'tb_favorito':'Hospedagens salvas por conta.',
'tb_pesquisa':'Histórico estruturado de pesquisas recentes da conta.',
'tb_filtro_pesquisa':'Modelo genérico de filtros; sem construtor de filtros persistidos na interface.',
'tb_guia':'Ficha interna/externa, vínculo, apresentação, diária e aprovação.',
'tb_status_reserva':'Catálogo de situações de reserva.',
'tb_status_pagamento':'Catálogo de situações financeiras.',
'tb_status_mensagem':'Situações de mensagem para o fluxo de atendimento.',
'tb_reserva':'Contratação/rascunho, titular, datas, total e situação.',
'tb_item_reserva':'Tipos de quarto e quantidade/diária congelada da reserva.',
'tb_reserva_hospede':'Ocupantes individualizados modelados; sem cadastro completo de cada hóspede na interface.',
'tb_reserva_status':'Histórico de transições da reserva.',
'tb_pagamento':'Tentativas, referência de provedor e situação financeira.',
'tb_pagamento_status':'Histórico de transições do pagamento.',
'tb_reserva_guia':'Contratação de guia associada à reserva independente do passeio.',
'tb_avaliacao_guia':'Modelo de avaliação; sem envio/consulta de avaliação pelo fluxo final.',
'tb_avaliacao_hospedagem':'Modelo de avaliação; não equivale à classificação informada do hotel.',
'tb_atendimento':'Conversas do SAC autenticado.',
'tb_mensagem':'Conteúdo e origem das mensagens do cliente e do bot.',
'tb_atendimento_historico':'Histórico de atendimento modelado; sem painel de operador humano.',
'tb_ocorrencia':'Relatos, alvos, vínculos e estado de análise.',
'tb_usuario_mfa_email':'Desafio, HMAC de código e tentativas do MFA.',
'tb_workflow_control':'Barreira de concorrência para decisões/restrições.',
'tb_ocorrencia_analise':'Decisões humanas versionadas, sem apagar o histórico.',
'tb_penalidade':'Advertência, suspensão/bloqueio, vigência e revogação.',
'tb_estorno':'Pedido, autorização, intenção, chave de provedor e execução de estorno.',
'tb_estorno_historico':'Transições auditáveis de decisão/execução do estorno.',
'tb_log':'Arquivo legado preservado, somente leitura à aplicação.',
'tb_audit_control':'Estado/versão de ativação do modelo de auditoria.',
'tb_audit_backfill_checkpoint':'Retomada da migração/reconciliação de eventos legados.',
'tb_audit_backfill_result':'Resultado de mapeamento de legado, sem inventar fatos.',
'tb_professional_control':'Versão e estado da migração das áreas profissionais.',
'tb_solicitacao_hospedagem':'Solicitação, responsável, endereço em rascunho e concessão do vínculo.',
'tb_idempotencia_profissional':'Chave, impressão da operação e resposta para repetição segura.',
'tb_foto_guia':'Metadados e organização das fotos do guia.',
'tb_recuperacao_senha':'Token em hash, expiração, uso/revogação e idempotência da redefinição.'}
for domain,cfg in data['domains'].items():purpose[cfg['table']]='Eventos do domínio '+domain+'; dados sanitizados e correlação.'
missing=[t['name'] for t in data['tables'] if t['name'] not in purpose]
if missing:raise ValueError(missing)

out=['## Anexo A Catálogo completo da API\n\nOs 133 itens abaixo foram extraídos do OpenAPI da base de referência. Resumos são identificadores de contrato, e não dispensa de conferir os controles de papel, vínculo, publicação e estado descritos nos capítulos. Fotos usam rotas geradas por domínio; endpoints administrativos que não possuem tela continuam identificados.\n\n']
groups={}
for op in data['operations']:groups.setdefault(op['tags'][0] if op['tags'] else 'Outros',[]).append(op)
for tag,ops in groups.items():
 out.append('### '+tag+'\n\n');out.append(table(['Método','Caminho','Finalidade'],[(o['method'],'`'+o['path']+'`',o['summary']) for o in ops]))
out.append('Acesso operacional: `/api-docs/` publica o Swagger e `/openapi.json` entrega o contrato. CORS, autenticação e autorização não são eliminados pela documentação interativa. O GET de saúde consulta o banco; não fornece monitoramento completo de infraestrutura.\n\n')
out.append('## Anexo B Persistência e dicionário de tabelas\n\nO inventário inclui 53 tabelas do schema-base e cinco adicionais da migração 005. Campos acrescentados por essa migração também aparecem nos registros correspondentes. Tipos, índices, CHECKs, defaults e SQL completos permanecem no schema/módulos e no inventário estruturado; a lista abaixo cobre todas as tabelas e seus campos identificados.\n\n')
for t in data['tables']:
 out.append('### '+t['name']+'\n\n'+purpose[t['name']]+'\n\n')
 out.append('**Campos:** '+', '.join('`'+c['name']+'`' for c in t['columns'])+'.\n\n')
 if t['references']:out.append('**Vínculos declarados na criação:** '+'; '.join('`'+r['column']+'` → `'+r['table']+'.'+r['target']+'`' for r in t['references'])+'.\n\n')
 out.append('**Fonte da criação:** `'+t['source']+'`. Alterações posteriores são aplicadas pelas migrações descritas no capítulo 14.\n\n')

states={1:('Implementado','Cadastro de cliente, documentos, persistência e validação.'),2:('Implementado','Senha e código de e-mail antes do JWT.'),3:('Implementado','Cidade/bairro/UF, período e hóspedes.'),4:('Implementado','Ofertas elegíveis e filtros; datas conferidas.'),5:('Implementado','Apresentação, comodidades, localização, fotos e diárias.'),6:('Implementado','Tipos de quarto e oferta por período.'),7:('Implementado','Conferência repetida e bloqueio/ocupação por datas.'),8:('Implementado','Seleção e total calculado no servidor.'),9:('Implementado no recorte','Confirmação após aprovação verificada do checkout de teste.'),10:('Implementado','Reservas próprias, detalhe, agenda e pós-reserva.'),11:('Implementado no recorte','Pendente sem cobrança; paga via pedido de estorno total humano.'),12:('Implementado no teste','Mercado Pago Checkout Pro; operação comercial não certificada.'),13:('Implementado','Tentativas, consulta e histórico de situações.'),14:('Não implementado','Regra financeira de sete dias não aplicada.'),15:('Parcial','Catálogo/busca visual de guias; sem motor especializado de disponibilidade por especialidade.'),16:('Implementado','Guias internos/externos com DTO público e condições de publicação.'),17:('Implementado','Pedido, aceite e pagamento independente do passeio interno.'),18:('Parcial','Contatos externos quando autorizados; não há contratação externa no checkout.'),19:('Somente modelado','Tabela de avaliação sem fluxo de avaliação do guia.'),20:('Implementado','Ocorrência, alvo e vínculos conferidos.'),21:('Implementado','ADMIN ativo e análise fundamentada/versionada.'),22:('Implementado','Ação explícita após procedência humana; vigência e revogação.'),23:('Implementado','Painel SAC autenticado.'),24:('Implementado','Mensagem, resposta e persistência própria.'),25:('Condicionado','Chave/flag no servidor; timeout e FAQ de contingência.'),26:('Condicionado','IA quando habilitada; FAQ em falha/ambiente simulado.'),27:('Não implementado','Não há transferência a atendimento humano.'),28:('Somente modelado','OPERADOR_SAC sem painel de fila.'),29:('Somente modelado','Sem gerenciamento humano de interações/encerramento.'),30:('Não implementado','Sem consulta de operador ao conjunto reserva/atendimento.'),31:('Não implementado','Sem escalonamento humano.'),32:('Implementado','Auditoria por domínio e transação crítica.'),33:('Implementado','Ator quando conhecido, operação, instante e correlação.'),34:('Implementado','Eventos de atendimento/mensagem, sem conteúdo no diff.'),35:('Parcial','Histórico próprio de chatbot; não há ciclo operacional humano completo.')}
original=(ROOT/'docs/MATRIZ_REQUISITOS_CP2.md').read_text(encoding='utf8')
rf=[];rnf=[]
for line in original.splitlines():
 if line.startswith('| RF'):
  cells=[c.strip() for c in line.strip('|').split('|')];n=int(cells[0][2:]);rf.append((cells[0],cells[1],*states[n]))
 if line.startswith('| RNF') and not '–' in line.split('|')[1]:
  cells=[c.strip() for c in line.strip('|').split('|')]
  if len(cells)==2 and cells[0][3:].isdigit() and not any(row[0]==cells[0] for row in rnf):rnf.append(cells)
assert len(rf)==35 and len(rnf)==14,(len(rf),len(rnf))
out.append('## Anexo C Rastreabilidade dos requisitos originais\n\nA descrição vem da matriz original do Checkpoint 2. A situação abaixo foi atualizada para a base desta entrega e substitui as classificações de outubro somente para esta análise. Implementado no recorte respeita as condições de teste e publicação descritas no corpo.\n\n')
out.append(table(['ID','Requisito','Situação','Atendimento na entrega'],rf))
rnfnotes=['Interface consistente; não substitui estudo formal com usuários.','Layouts e testes em múltiplas larguras; axe em cenários claros/escuros.','Sem metas/carga em produção medidas; lotes e timeouts são controles, não benchmark.','JWT/MFA, conta ativa, perfil/propriedade e validação no backend.','bcrypt, segredo no servidor, DTO reduzido; não implica proteção absoluta do cliente.','Transações, locks e ocupação por período, com concorrência em MySQL real.','HTTPS e identidade/host/referência de pagamento; IA sem autoridade de negócio.','Treze domínios, contexto e eventos ligados à operação.','Módulos/camadas, testes, contratos e lockfiles; separação de repositório não é rígida em todos os serviços.','Idempotência, rollback, intenção de estorno e estados incertos preservados.','Saúde/CI e procedimento de deploy; sem SLA nem ensaio de desastre completo.','Códigos padronizados e mensagens orientadas ao usuário.','Exposição por finalidade; chat livre ainda pode conter dados inseridos pelo usuário.','Ator/instante/resultado/motivo, correlação e diff permitido; política integral de retenção permanece pendente.']
out.append(table(['ID','Requisito não funcional','Evidência e limite'],[(row[0],row[1],rnfnotes[i]) for i,row in enumerate(rnf)]))

out.append('## Anexo D Dependências diretas resolvidas\n\nVersões extraídas dos dois package-lock.json. Dependências transitivas completas continuam nos lockfiles, que fazem parte das fontes da entrega. Dependências de documentação são separadas do runtime do produto.\n\n')
for kind,pkg in data['packages'].items():
 out.append('### '+('Backend' if kind=='backend' else 'Frontend e Android')+'\n\n')
 out.append(table(['Pacote','Versão resolvida','Grupo'],[(x['name'],x['locked'],'Execução') for x in pkg['dependencies']]+[(x['name'],x['locked'],'Desenvolvimento/teste') for x in pkg['devDependencies']]))
out.append('## Anexo E Serviços e apresentação\n\nCada arquivo abaixo integra a base examinada. Nomes de serviço indicam responsabilidade técnica; não constituem permissões ou um botão adicional no produto.\n\n')
for title,key in [('Serviços de aplicação','services'),('Arquivos de telas','screens'),('Componentes e hooks de apresentação','components'),('Arquivos de roteamento HTTP','routes')]:
 out.append('### '+title+'\n\n');out.append(table(['Arquivo','Responsabilidade'],[(p,' '.join(Path(p).stem.replace('.service','').replace('.routes','').replace('-',' ').split())) for p in data[key]]))
out.append('## Anexo F Comandos e automações\n\nA lista identifica os comandos versionados. Comandos de migração, bootstrap, alteração de permissões, envio de e-mail, integração real ou deploy exigem o ambiente e a autorização correspondentes; listar um script não autoriza executá-lo contra produção.\n\n')
for kind,pkg in data['packages'].items():
 out.append('### Comandos '+kind+'\n\n');out.append(table(['Script npm','Comando definido'],[('`'+name+'`','`'+value+'`') for name,value in pkg['scripts'].items()]))
out.append('### Workflows\n\n');out.append(table(['Arquivo','Finalidade'],[(p,{'backend-tests.yml':'Sintaxe, integridade, checksums, dependências, cobertura e MySQL real.','frontend-tests.yml':'Unitários, build e Playwright.','android-tests.yml':'Sync, APK, testes/análise e artefatos Android.'}.get(Path(p).name,'Automação versionada.')) for p in data['workflows']]))
out.append('### Scripts e utilitários versionados\n\n')
for file in data['scripts']:out.append('- `'+file+'`\n')
out.append('\n## Anexo G Catálogo de eventos de auditoria\n\nSão tipos de eventos declarados, e não contagens de execução. O resultado SUCESSO/FALHA/NEGADO e os fatos permitidos dependem do caminho.\n\n')
out.append(table(['Evento','Domínio','Operação declarada'],[(e['event'],e['domain'],e.get('operation','')) for e in data['auditCatalog']['events']]))
out.append('## Anexo H Evidências, fontes e manutenção documental\n\n')
out.append('As fontes primárias desta edição são `src/`, `frontend/src/`, `database/`, os dois lockfiles, `src/docs/openapi.yaml`, os testes e as configurações de infraestrutura da base `929bf72`. A matriz original mantém a redação dos requisitos; sua avaliação atual está no anexo C.\n\n')
out.append('Resultados locais de cidades: `docs/planos/cidades/validacao.json`. CI do PR 31: [backend e MySQL](https://github.com/luizferraresso/Codesync/actions/runs/47202146291), [frontend](https://github.com/luizferraresso/Codesync/actions/runs/47202146582) e [Android](https://github.com/luizferraresso/Codesync/actions/runs/47202146286). Os registros desta revisão documental incluem inventário, fontes, validação dos arquivos e consulta pública, sem credenciais.\n\n')
out.append('Os quatro documentos possuem fonte Markdown, PDF para leitura e DOCX editável. Diagramas possuem fonte editável e PNG. Atualizações devem preservar o estado anterior e registrar versão/data, sem reescrever uma evidência histórica como se fosse execução atual. Os arquivos de apoio mantêm a distinção entre função integrada, publicação e modelo sem implementação.\n')
out.append('\n## Anexo I Configuração e arquivos complementares\n\nOs nomes abaixo identificam configuração, não valores de credencial. A aplicação valida esses parâmetros no início; defaults e condições estão em `src/config/env.js` e no arquivo de exemplo.\n\n')
out.append(', '.join('`'+name+'`' for name in data['configuration'])+'.\n\n')
out.append('### Outros módulos do backend\n\nControllers, repositórios, validadores, middlewares, utilitários, configuração, auditoria e CLI completam os serviços/rotas já listados.\n\n')
for file in data['backendModules']:
 if file not in data['services'] and file not in data['routes']:out.append('- `'+file+'`\n')
out.append('\n### Outros módulos do frontend\n\n')
for file in data['frontendModules']:
 if file not in data['screens'] and file not in data['components']:out.append('- `'+file+'`\n')
out.append('\n### Ambientes Compose\n\n')
for file in data['compose']:out.append('- `'+file+'`\n')
out.append('\n### Glossário técnico\n\n')
out.append(table(['Termo','Significado no projeto'],[('SPA','Aplicação de página única que muda telas no cliente.'),('Monólito modular','Backend implantado como unidade, com módulos separados por responsabilidade.'),('API REST','Interface HTTP entre frontend/app e regras do servidor.'),('DTO','Conjunto explícito de campos autorizado para resposta.'),('JWT','Token assinado que identifica a sessão; não contém a senha.'),('MFA','Etapa adicional de código por e-mail após conferir a senha.'),('Idempotência','Repetir a mesma intenção não produz outra operação de negócio.'),('Transação','Conjunto de gravações confirmado ou revertido como unidade.'),('FOR UPDATE','Bloqueio de registro usado para serializar alterações concorrentes.'),('Conciliação','Conferência do estado local com o provedor externo.'),('Webhook','Notificação enviada pelo provedor; não implementada neste fluxo.'),('CI','Verificações automáticas por integração de código.'),('Deploy','Publicação de uma versão em um ambiente de execução.'),('Build','Geração dos artefatos executáveis a partir dos fontes.'),('Schema','Estrutura de tabelas, colunas, índices e restrições do banco.'),('Rascunho editorial','Cadastro salvo que ainda não foi publicado.'),('Rascunho de reserva','Datas/observações sem contratação de quarto e sem cobrança.')]))
(DEST/'ANEXOS_TECNICOS.md').write_text(''.join(out),encoding='utf8')
print(json.dumps({'apiOperations':len(data['operations']),'tables':len(data['tables']),'RF':len(rf),'RNF':len(rnf),'auditEvents':len(data['auditCatalog']['events'])}))
