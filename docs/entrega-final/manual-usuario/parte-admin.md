### E.1 Entender o perfil de administrador

O administrador (ADMIN) é uma conta interna da equipe da plataforma. Ela não é criada pelo cadastro público e a senha não deve ser compartilhada com hotéis, guias ou clientes. O administrador usa as mesmas telas de acesso da Parte A e vê, no Perfil, um grupo Área profissional com quatro atalhos:

| Atalho | Para que serve |
| --- | --- |
| Área da hospedagem | Abrir as hospedagens para consulta e manutenção |
| Administração de cadastros | Aprovar ou reprovar hospedagens e guias enviados |
| Decisões humanas e estornos | Decidir estornos, analisar ocorrências e aplicar ou revogar penalidades |
| Logs de auditoria | Consultar todos os eventos do sistema |

![Perfil do administrador, com os atalhos da Área profissional. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-admin-perfil.png)

![Perfil do administrador e Administração de cadastros. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-admin-1.png)

Toda decisão do administrador é humana e fica registrada na auditoria. O sistema não aplica estorno, penalidade ou aprovação por conta própria, e o SAC automático não tem essa autoridade. O administrador não pode decidir um caso em que tenha conflito de interesse.

### E.2 Aprovar ou reprovar cadastros

1. Abra Perfil e toque em Administração de cadastros.
2. Em Tipo de cadastro, escolha Todos, Hospedagens ou Guias. Em Situação, escolha Enviado para aprovação para ver a fila de análise.
3. Toque em Analisar cadastro no item desejado.
4. Confira dados, endereço, quartos, fotos e a apresentação profissional.
5. Para aprovar, use Aprovar cadastro. O cadastro é publicado e passa a aparecer no catálogo.
6. Para reprovar, preencha Motivo da reprovação (no mínimo dez caracteres) e use Reprovar cadastro. O titular lê o motivo, corrige e envia de novo.

![Administração de cadastros, com a fila Enviado para aprovação e o link Analisar cadastro. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-admin-cadastros.png)

Se outra pessoa alterou o cadastro enquanto você analisava, a tela avisa que a versão ficou desatualizada: atualize, releia e decida de novo. A tela de análise mostra apenas o que é necessário para decidir; não registre documentos ou dados pessoais no motivo.

### E.3 Decidir estornos

Um pedido de estorno é sempre de devolução total e começa pelo cliente, pelo guia ou pelo hotel. Autorizar e executar são ações separadas.

1. Abra Perfil e toque em Decisões humanas e estornos.
2. Preencha Justificativa (mínimo de 10 caracteres) em Motivo da próxima ação administrativa. Sem ela, os botões ficam desabilitados.
3. Em Fila de estornos, leia o pedido, a situação e o total. Use Consultar histórico do pedido para ver as decisões anteriores.
4. Decida: Autorizar estorno total ou Recusar pedido.
5. Depois de autorizar, use Executar ou retomar estorno total para pedir a devolução ao Mercado Pago.
6. Se o resultado ficar em conferência, use Conciliar com o provedor, que consulta o provedor sem enviar nova devolução.
7. A mensagem Operação registrada. Confira a situação atual abaixo. confirma que a ação foi gravada; confira a situação na própria tela.

![Decisões humanas e estornos: justificativa, fila de estornos e fila de ocorrências. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-admin-decisoes.png)

| Situação do pedido | O que o administrador faz |
| --- | --- |
| Pedido aguardando análise humana | Decidir: autorizar ou recusar, com justificativa |
| Autorizado, aguardando execução | Executar o estorno total |
| Processando no provedor | Aguardar e atualizar a tela |
| Resultado em conferência | Conciliar com o provedor |
| Conciliação administrativa necessária | Investigar a divergência; não há repetição automática |
| Reembolso confirmado pelo Mercado Pago | Nada: o serviço foi cancelado |

O pagamento do sistema é de teste, portanto a devolução ocorre no ambiente de teste do Mercado Pago. Não execute estorno em dados de demonstração sem combinar com a equipe.

### E.4 Analisar ocorrências e aplicar penalidades

1. Na mesma tela Decisões humanas e estornos, vá a Fila de ocorrências e use Filtrar situação (Todas, ABERTA, EM_ANALISE, PROCEDENTE, IMPROCEDENTE ou ENCERRADA).
2. Toque na ocorrência para ler o relato e o Histórico de decisões humanas.
3. Escolha o Resultado da análise e escreva a Análise fundamentada.
4. Use Registrar análise humana sem aplicar pena. A análise por si só não pune ninguém.
5. Se a ocorrência for procedente e a pena for necessária, escolha o Tipo de penalidade (ADVERTENCIA, SUSPENSAO_TEMPORARIA ou BLOQUEIO), informe o Término quando for suspensão e marque Confirmo a decisão humana para este alvo, tipo, motivo e duração.
6. Use Aplicar penalidade validada. Cada decisão aceita uma única penalidade.
7. Para desfazer, abra Penalidades e revogação, informe a justificativa e use revogar. O histórico é preservado.

Advertência não bloqueia ninguém; suspensão e bloqueio impedem novas contratações ou publicações do alvo enquanto estiverem vigentes. Reservas existentes e consultas continuam disponíveis.

![Fila de ocorrências com uma ocorrência aberta para análise e os campos de penalidade. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-admin-ocorrencia.png)

### E.5 Consultar os logs de auditoria

1. Abra Perfil e toque em Logs de auditoria.
2. Informe o período em De (UTC) e Até (UTC). O intervalo máximo é de 31 dias; Até agora usa o horário atual.
3. Escolha Domínio, Resultado e, se quiser, Entidade (ID), Autor (ID), Requisição (request_id) ou Evento.
4. Use Aplicar filtros. Para voltar ao padrão, use Limpar filtros.
5. Na lista, abra Ver detalhes para ler evento, resultado, motivo, alterações permitidas e eventos relacionados da mesma requisição. Em eventos de reserva, o detalhe pode trazer o quadro Contexto da reserva e o link Abrir reserva.
6. Alterne entre São Paulo e UTC para ver os horários. Use Arquivo legado para consultar o histórico importado (somente leitura, exclusivo do ADMIN) e Atualizar para recarregar.

![Logs de auditoria, com filtros e lista de eventos. Versão web (computador). Captura da interface com dados fictícios.](imagens/manual/web-admin-logs.png)

![Decisões humanas e Logs de auditoria. Versão mobile (celular e aplicativo Android). Captura da interface com dados fictícios.](imagens/manual/fig-mobile-admin-2.png)

O resultado NEGADO indica uma tentativa sem permissão e FALHA, uma operação que não concluiu. Os logs não mostram senhas, tokens ou códigos, e o conteúdo de alguns eventos aparece omitido por segurança. Eventos não podem ser apagados ou corrigidos pela tela.

### E.6 O que o administrador não faz pela tela

- Criar contas de gestor ou de operador de SAC: isso é feito pela equipe técnica, fora das telas.
- Marcar hóspede como chegado ou concluído, editar uma reserva de cliente ou redefinir a senha de alguém.
- Alterar o valor de um pagamento ou um estorno parcial. Só existe estorno total.
- Executar testes de pagamento com dinheiro real: o Mercado Pago está em modo de teste.
