# HospedJá — melhorias de design

> **Etapa seguinte (publicada em 02/12/2026, commit `83ed227`):** endereço pelo CEP e ajustes de navegação, hospedagem, fotos, formulários e reservas em [cep-ux/README.md](cep-ux/README.md).

Implementação em 02/12/2026, na branch `feat/design-hospedja-isolado`, baseada na `main` `fed0f6a`, que já contém a integração de pagamento. Trabalho realizado em uma worktree separada.

A branch também recebeu a atualização de documentação `0d272cb` (PR #11), sem conflito com o pagamento.

## Resultado

- Cores, tipografia, botões, campos, avisos, cartões e ícones SVG compartilham um padrão visual.
- Cabeçalho desktop reúne marca, navegação e conta; celular mantém a navegação inferior. Detalhes e áreas profissionais têm orientação e retorno consistentes.
- Catálogo tem abertura mais compacta, filtros e atualização próximos dos resultados, preços legíveis e uma composição horizontal quando existe apenas uma hospedagem no desktop.
- Galeria apresenta uma foto principal com seleção de miniaturas por toque ou teclado. Carregamento, falha e ausência de fotos têm estados distintos e espaço reservado.
- Detalhes organizam apresentação, comodidades e quartos. Classificação informada da hospedagem é identificada como tal, sem simular avaliações.
- Login, cadastro de cliente, cadastro de guia e recuperação de senha compartilham uma composição em duas colunas no desktop e uma coluna no celular. Rótulos ficam visíveis durante o preenchimento.
- Perfil organiza acessos pessoais e profissionais em grupos; administração mostra situações com texto e cor.
- Cadastro profissional tem progresso compacto, com etapa atual e cinco controles em uma linha no celular. Dados principais, CNPJ opcional e contatos estão no mesmo formulário.
- Reservas e pagamento seguem o padrão visual. Chaves de idempotência, validação do endereço do checkout, cálculo pelo servidor e consulta da situação do pagamento foram preservados.
- Web abre diretamente no catálogo; Android exibe a introdução até ela ser concluída ou pulada. A preferência local é independente da sessão da conta.
- Corrigido o corte no topo do Motorola: `StatusBar.overlaysWebView` fica desativado na configuração e na inicialização. Um teste instrumentado compara a posição real do WebView com a área da barra de status.
- No Android 15 ou posterior, o contêiner nativo reserva explicitamente os insets das barras e do recorte. Isso preserva o conteúdo quando o sistema aplica edge-to-edge ao target 35, sem remover a verificação instrumentada. Referência: [Android Developers](https://developer.android.com/develop/ui/views/layout/edge-to-edge).

## Validação

| Verificação | Resultado |
| --- | --- |
| Backend unitário/HTTP | 654 testes, 43 suítes, aprovados |
| Cobertura do backend | Aprovada com os limites existentes |
| Frontend unitário | 22 testes aprovados |
| TypeScript e build web | Aprovados |
| Playwright | 37 testes aprovados, incluindo pagamento, permissões, recuperação e novos cenários visuais |
| Responsividade | Testadas larguras de 360, 390, 720, 768, 1280 e 1440 px; sem deslocamento horizontal nas telas verificadas |
| Android | APK gerado; testes locais e lint aprovados |
| Motorola G60s / Android 12 | 4 testes instrumentados aprovados, incluindo proteção do topo |
| Interface no aparelho | 7 verificações da versão visual aprovadas com sessão ADMIN; após o ajuste nativo para Android 15, 6 leituras públicas aprovadas e área profissional dispensada por sessão ausente |

Os cenários novos de navegador cobrem entrada direta na web, busca com e sem acentos, 0/1/2/6 hospedagens, galeria por teclado, perfis de cliente/guia/gestor/ADMIN, progresso do cadastro e largura das telas principais. A largura de 720 px também verifica a composição em um espaço equivalente à metade de uma tela de 1440 px; não representa um teste completo de todos os níveis de zoom do navegador.

Os testes de navegador usam respostas simuladas. No aparelho, as leituras usaram a API e as fotos publicadas na AWS; o script bloqueia métodos de envio durante a conferência e nunca lê credenciais. As áreas profissionais foram abertas com a sessão inserida pelo responsável no próprio celular. O formulário foi focado com teclado aberto, sem preencher nem salvar dados.

Evidências: [aparelho — última conferência](evidencias/aparelho.json), [conferência com ADMIN da versão visual](evidencias/aparelho-admin-validado.json), [captura do catálogo no aparelho](evidencias/catalogo-aparelho.png) e as capturas locais nesta pasta. A evidência de assinatura e o hash do APK estão em [apk.json](../../mobile/evidencias/apk.json); a instrumentação fica em [physical-device.json](../../mobile/evidencias/physical-device.json).

## Reprodução

```powershell
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
$env:PLAYWRIGHT_EXECUTABLE_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:PLAYWRIGHT_PORT='4175'
npm.cmd run test:e2e --prefix frontend
npm.cmd run android:apk --prefix frontend
npm.cmd run android:test --prefix frontend
python docs/mobile/test-device.py
node docs/mobile/test-design-phone.cjs
python scripts/verify-android-apk.py
npm.cmd run checksums:update
npm.cmd run checksums
```

O build Android e o build web usam a mesma pasta `frontend/dist`. Execute-os em sequência e reconstrua o modo web antes dos testes Playwright. `PLAYWRIGHT_PORT` permite isolar a prévia de outros trabalhos; o padrão do CI continua sendo 4173.

O script `test-professional-phone.cjs` foi ajustado ao rótulo “Administrador” e espera o carregamento das imagens antes de contar fotos. O script de conferência visual `test-design-phone.cjs` restaura o `fetch` original inclusive se uma verificação falhar.

## Publicação

O APK foi atualizado no aparelho com `install -r`, preservando os dados. A cópia de entrega é `entrega-mobile/HospedJa-android-aws-debug.apk`, fora do repositório.

Publicado em **02/12/2026, às 11h41 de Brasília**, no commit `0f412b1` (`main`, [PR #12](https://github.com/luizferraresso/Codesync/pull/12)), após todos os checks do CI aprovarem, inclusive a instrumentação no Android 15. Fluxo executado: status → upload → deploy → verify. O navegador público confirmou catálogo, detalhes, quartos, autenticação, responsividade e configuração de pagamento desligada. Sem migração e sem operações de negócio nas conferências visuais; volume de fotos e versão anterior preservados.

Site: https://44.201.28.10. Evidências adicionais: `evidencias/ci-pr12.json` e `evidencias/verificacao-publica-design.json`.
