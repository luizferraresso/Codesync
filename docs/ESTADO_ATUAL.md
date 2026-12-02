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

## Funcionalidades disponíveis

| Área | O que funciona |
| --- | --- |
| Conta | Cadastro de cliente e guia, login, perfil, troca de senha e **recuperação por e-mail** |
| Catálogo | Hospedagens, quartos e guias aprovados, com **fotos**, busca e filtros |
| Área da hospedagem | Cliente solicita hospedagem em etapas (dados, endereço, quartos, fotos); depois de aprovado, vira gestor e mantém seus hotéis |
| Área do guia | Ficha profissional, fotos, envio e reenvio após reprovação |
| Administração | Fila de cadastros com correção, aprovação e reprovação com motivo; logs de auditoria e arquivo legado |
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
| Favoritos, pesquisas, avaliações, atendimento/mensagens (SAC), penalidades | **Só modelado** |
| Disponibilidade por datas, cobrança (Mercado Pago), estorno | **Planejado**, fora desta entrega |

## Qualidade

<!-- Números finais atualizados após a publicação de 02/12/2026. -->
| Conjunto | Resultado |
| --- | --- |
| Backend unitário/HTTP (Jest) | 483 testes, 37 suítes |
| Frontend unitário | 15 testes |
| Navegador com respostas simuladas (Playwright) | 27 testes |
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
| APK de depuração (debug) | Build de release assinado |
| Sessão de 1 hora sem renovação | Refresh token |
| Sem disponibilidade por datas, cobrança e SAC | Próximos incrementos já planejados (`docs/planos/`) |
