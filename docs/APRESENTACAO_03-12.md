# Apresentação de 03/12/2026: roteiro, checklist e plano B

Endereços: [site](https://44.201.28.10/) · [Swagger](https://44.201.28.10/api-docs/) · [health](https://44.201.28.10/health). Estado oficial: [ESTADO_ATUAL.md](ESTADO_ATUAL.md).

## Roteiro sugerido

Ajuste nomes e tempos conforme a duração confirmada. Cada pessoa usa a **própria conta**.

| Etapa | Quem | Na tela | O que dizer |
| --- | --- | --- | --- |
| 1. Problema e proposta | Integrante 1 | Tela inicial do site | Plataforma para encontrar hospedagens e guias; site e Android sobre a mesma API |
| 2. Arquitetura | Integrante 1 | Diagrama do [ESTADO_ATUAL](ESTADO_ATUAL.md) | EC2 + Nginx/HTTPS + Docker, RDS privado com TLS, SES, camadas do backend |
| 3. Cadastro de hospedagem | Integrante 2 (conta cliente) | Perfil → Cadastrar minha hospedagem | Etapas, rascunho salvo, quarto com foto, envio para aprovação |
| 4. Aprovação | Integrante 3 (ADMIN) | Perfil → Administração de cadastros | Fila, conferência, aprovação; cliente vira gestor e precisa entrar de novo |
| 5. Catálogo | Integrante 2 | Início → hospedagem aprovada | Foto, quartos, diária; cadastro novo só aparece após aprovação |
| 6. Guia | Integrante 4 (conta guia) | Perfil → Área do guia | Ficha, fotos, envio; guia aprovado no catálogo |
| 7. Auditoria | Integrante 3 (ADMIN) | Perfil → Logs de auditoria | Eventos do que acabou de acontecer; sem CPF, senha ou token |
| 8. Recuperação de senha | Integrante 3 | Login → Esqueci a senha | Resposta genérica, link de 20 minutos, uso único, sessões revogadas |
| 9. Android | Integrante 5 | Celular | Mesmo fluxo e mesmos dados no app |
| 10. Qualidade e limites | Integrante 5 | [ESTADO_ATUAL](ESTADO_ATUAL.md) → Qualidade e Limites | Testes com banco real; o que um produto real exigiria |

**Dica para a etapa 3:** deixe uma solicitação **já preenchida e salva** antes da apresentação e mostre só o envio. Fazer o cadastro inteiro ao vivo consome tempo.

## Checklist da véspera (quarta à noite)

- [ ] `https://44.201.28.10/health` responde `{"status":"ok"}`.
- [ ] Certificado válido por ao menos 2 dias: abra o site, clique no cadeado e confira a validade, ou rode o comando abaixo.
- [ ] Catálogo com as hospedagens, quartos e guias de demonstração, com fotos.
- [ ] Login testado com cada conta da apresentação (cliente, guia, ADMIN).
- [ ] Recuperação de senha testada com o e-mail verificado (chega em até 1 minuto; confira o spam).
- [ ] APK novo instalado no celular da apresentação; login feito (a sessão dura 1 hora, então refazer pouco antes).
- [ ] Celular com dados móveis (4G), sem depender do Wi-Fi do local.
- [ ] Plano B local testado (abaixo).
- [ ] Gravação de tela do fluxo completo feita como último recurso.
- [ ] **Ninguém** faz deploy, reinicia a EC2 ou altera a AWS até o fim da apresentação.

Conferir a validade do certificado (somente leitura):

```bash
echo | openssl s_client -connect 44.201.28.10:443 -servername 44.201.28.10 2>/dev/null | openssl x509 -noout -enddate
```

## Plano B (se a AWS falhar)

**Quem decide:** o integrante 1, se o health falhar 10 minutos antes do horário.

1. Na raiz do repositório: `node scripts/setup-p0-hml.cjs` (só na primeira vez).
2. `docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml up -d --build --wait`
3. `docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml exec -T api node scripts/migrate.js`
4. Abrir **http://127.0.0.1:3106/**. Para criar contas fictícias locais: `docker compose --env-file .env.p0-hml -f compose.professional-hml.yaml exec -T api node - < docs/planos/p1/prepare-live-e2e.cjs` (a senha aparece na saída JSON).
5. Celular: mostrar a gravação de tela ou o site local em modo responsivo (o APK aponta só para a AWS).

O plano B não envia e-mail real; a recuperação de senha fica desligada no ambiente local.
