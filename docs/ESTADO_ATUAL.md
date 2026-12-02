# HospedJá — estado atual do projeto

**Documento oficial para a apresentação de 03/12/2026.** Os demais relatórios datados em `docs/` são históricos e registram o estado de cada etapa.

Equipe CodeSync. Os modelos (requisitos, DER, diagramas de classes e de sequência) foram produzidos pelo grupo. O frontend partiu do protótipo Figma e da contribuição de um integrante, e o aplicativo Android foi iniciado por outro colaborador. A integração, as correções e as etapas finais foram construídas sobre essa base.

## Arquitetura

```text
Site (React/TypeScript)   ─┐
                           ├─ HTTPS ─ Nginx (EC2) ─ API Node.js/Express (Docker) ─ MySQL 8.4 (RDS privado, TLS)
Android (Capacitor)        ─┘                              │
                                                           ├─ Fotos: volume persistente na EC2
                                                           └─ E-mail: Amazon SES (recuperação de senha)
```

- **AWS:** EC2 t3.micro com Nginx/HTTPS e Docker; RDS MySQL 8.4 sem acesso público, criptografado e acessível só pela EC2; segredos no SSM Parameter Store; a role da EC2 tem só as permissões necessárias.
- **Backend:** rotas → validação Zod → controllers → serviços (regras, permissões, transações) → repositórios SQL.
- **Segurança:**
  - senha com bcrypt e sessão JWT com versão (trocar ou recuperar a senha revoga as sessões);
  - perfil e vínculos lidos do banco a cada requisição;
  - cadastro de terceiro responde 404;
  - rate limit no login e na recuperação de senha.
- **Auditoria:** eventos por domínio (13 destinos), gravados na mesma transação da operação; falha na auditoria desfaz a operação. Os 303 registros históricos estão preservados como somente leitura.

## Publicação em produção (02/12/2026, madrugada)

| Etapa | Resultado |
| --- | --- |
| Commit publicado | `f671034` (branch-Luiz), enviado como pacote e construído na EC2 |
| Snapshot antes da migração | `hospedja-pre-p1-20261202-0232`, disponível |
| Migração 005 + permissões nas 4 tabelas novas | Aplicada; política IAM temporária removida ao final |
| Nginx | Limite de upload de 6 MB |
| SES | Permissão de envio só para o remetente verificado; e-mail de recuperação aceito pelo SES |
| Deploy | Candidato aprovado, preflight e verificação de release OK; versão anterior preservada para rollback |
| Verificação pública HTTPS | Health, Swagger, rotas novas protegidas (401), recuperação 202, catálogo 200 |
| Recuperação de senha em produção | Validada pelo responsável: e-mail recebido, senha trocada, senha antiga recusada e nova aceita |
| Atualização 02/12, 01h20 | Commit `46acc4f` (PR #7): redução de fotos no aparelho. Só frontend, sem migração; candidato aprovado, versão anterior preservada para rollback, verificação pública OK |
| Atualização 02/12, 01h52 | Commit `1adc5a4` (PR #7): cadastro de guia explica que a ficha precisa ser enviada à aprovação; ADMIN só decide cadastros enviados. Só frontend e uma mensagem da API, sem migração; verificação pública OK |
| Atualização 02/12, 05h37 | Commit `3659861` (PR #8): **favoritos salvos na conta** (`/api/v1/favoritos`). Sem migração (`tb_favorito` já existia); o preflight passou a exigir e confirmou o GRANT de escrita em `tb_favorito`. Candidato aprovado, versão anterior preservada para rollback; verificação pública OK e rotas de favoritos protegidas (401) |
| APK | Gerado com as telas novas (`entrega-mobile/HospedJa-android-aws-debug.apk`), instalado e validado no Moto G60s (Android 12): 4 de 4 testes instrumentados, 8 de 8 das telas novas (só leitura) e 7 de 7 de regressão |

Evidências sem segredos: `docs/planos/p7/evidencias/`. Ponto de retorno: tag `pre-p1-estavel` mais o snapshot acima.

## Funcionalidades disponíveis

| Área | O que funciona |
| --- | --- |
| Conta | Cadastro de cliente e guia, login, perfil, troca de senha e **recuperação por e-mail** |
| Catálogo | Hospedagens, quartos e guias aprovados, com **fotos**, busca e filtros |
| Área da hospedagem | Cliente solicita hospedagem em etapas (dados, endereço, quartos, fotos); depois de aprovado, vira gestor e mantém seus hotéis |
| Área do guia | Ficha profissional, fotos, envio e reenvio após reprovação |
| Administração | Fila de cadastros com correção, aprovação e reprovação com motivo; logs de auditoria e arquivo legado |
| Favoritos | Coração no catálogo salva a hospedagem na conta; aba Favoritos do perfil lista as salvas (site; no app após gerar novo APK) |
| Reservas | Rascunhos de reserva e cancelamento (sem cobrança) |
| Android | Mesmo frontend empacotado no APK, falando com a mesma API da AWS |

**Regras de publicação:** cadastro novo nasce em rascunho e só aparece no catálogo depois da aprovação do ADMIN. Diária, quantidade e situação do quarto mudam na hora. Mudanças de apresentação (textos, endereço, fotos) voltam para aprovação. Edições concorrentes são detectadas pela versão do registro (409) e reenvios repetidos não duplicam operações (`Idempotency-Key`).

## Modelado × implementado

| Grupo de tabelas | Situação |
| --- | --- |
| Usuários, endereços, hotéis, endereço do hotel, gestores, tipos de quarto, guias | **Em uso** |
| Fotos de hotel, quarto e guia; solicitações; recuperação de senha; idempotência | **Em uso** (migração 005) |
| Reservas, itens, histórico de status, pagamentos internos, ocorrências | **Em uso**, sem cobrança real |
| Logs por domínio, controle e reconciliação da auditoria | **Em uso** |
| Favoritos | **Em uso** (API `/api/v1/favoritos`) |
| Pesquisas, avaliações, atendimento/mensagens (SAC), penalidades | **Só modelado** |
| Disponibilidade por datas, cobrança (Mercado Pago), estorno | **Planejado**, fora desta entrega |

## Qualidade

<!-- Números finais atualizados após a publicação de 02/12/2026. -->
| Conjunto | Resultado |
| --- | --- |
| Backend unitário/HTTP (Jest) | 556 testes, 40 suítes |
| Frontend unitário | 19 testes |
| Navegador com respostas simuladas (Playwright) | 30 testes |
| Navegador → API → MySQL reais (homologação local) | 4 testes: cadastro com fotos, aprovação, catálogo, gestor |
| Fluxo HTTP completo com MySQL 8.4 real | 13 cenários, também com uma conta com as mesmas permissões da produção |
| Áreas profissionais, fotos e senha com MySQL 8.4 real | 14 + 17 cenários |
| Simulação do script de deploy | 8 cenários |
| Especificação OpenAPI | Validada (openapi-spec-validator) |

## Limites conhecidos e o que um produto real exigiria

| Limite atual | Em um produto real |
| --- | --- |
| Endereço por IP público (`44.201.28.10`), com certificado de 6 dias renovado automaticamente | Domínio próprio e IP Elástico |
| Deploy por pacote do commit enviado via SSM | Pipeline de entrega contínua a partir da `main` |
| Backup automático de 1 dia mais snapshots manuais antes de cada migração; restauração não ensaiada | Retenção maior e ensaio periódico de restauração |
| SES em modo sandbox: envia só para o e-mail verificado | Domínio verificado e saída do sandbox |
| Fotos em volume da EC2 | S3 com CDN |
| Servidor recusa foto acima de 16 MP; o site e o app reduzem a foto no aparelho para até 2560 px (≤ 12 MP) antes do envio, então câmeras de celular funcionam normalmente | Também aceitar resoluções maiores direto no servidor, com mensagem específica |
| APK de depuração (debug) | Build de release assinado |
| Sessão de 1 hora sem renovação | Refresh token |
| Sem disponibilidade por datas, cobrança e SAC | Próximos incrementos já planejados (`docs/planos/`) |
