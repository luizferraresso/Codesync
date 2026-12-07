'use strict';
// Capturas do Manual do Usuário: build real do frontend, API simulada (somente leitura), dados fictícios
// e rede externa bloqueada. Gera as versões web (1280x800) e mobile (390x844, escala 2) de cada tela.
// Uso: node scripts/capture-manual-usuario.cjs [nome-da-captura ...]
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const {chromium} = require(process.env.DOCS_PLAYWRIGHT_MODULE || '../frontend/node_modules/@playwright/test');
const root = path.resolve(__dirname, '..');
const dist = path.resolve(process.env.DOCS_FRONTEND_DIST || path.join(root, 'frontend/dist'));
const output = path.join(root, 'docs/entrega-final/imagens/manual');
fs.mkdirSync(output, {recursive: true});
const port = 4197, origin = `http://127.0.0.1:${port}`;
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const stamp = n => day(n) + ' 10:00:00';
const iso = n => new Date(Date.now() + n * 86400000).toISOString();

const contacts = {email: 'contato@example.test', telefone: null, publicar_email: false, publicar_telefone: false};
const hotel = {id_hotel: '7', nome: 'Pousada Exemplo', categoria: 'POUSADA', descricao: 'Apresentação ilustrativa de uma hospedagem usada somente nas capturas do manual.', comodidades: ['Wi-Fi', 'Estacionamento', 'Café da manhã'], checkin_inicio: '14:00', checkout_fim: '12:00', status: 'ATIVO', cidade: 'Ubatuba', estado: 'SP', bairro: 'Centro', estrelas: 3, valor_a_partir: '150.00'};
const room = {id_tipo_quarto: '9', id_hotel: '7', nome: 'Duplo Exemplo', tipo: 'STANDARD', descricao: 'Quarto fictício para demonstração do formulário.', capacidade: 2, quantidade_camas: 1, tamanho_m2: '25.00', valor_diaria: '150.00', quantidade_disponivel: 3, status: 'DISPONIVEL'};
const managedHotel = {id_hotel: '7', dados: {...hotel, contatos: contacts}, endereco: {cep: '11680000', rua: 'Rua Exemplo', numero: '100', bairro: 'Centro', cidade: 'Ubatuba', estado: 'SP', pais: 'BR'}, fotos: [], versao: 2, estado: 'ENVIADA', publicado: false};
const managedRoom = {id_tipo_quarto: '9', id_hotel: '7', dados: room, fotos: [], versao: 1, estado: 'RASCUNHO'};
const guide = {id_guia: '21', nome: 'Guia Exemplo', descricao: 'Apresentação ilustrativa do serviço de guia.', especialidade: 'Cultura e roteiros locais', area_atuacao: 'Ubatuba e região', servicos_oferecidos: 'Passeios culturais de um dia.', valor_diaria: '180.00', status: 'ATIVO', status_aprovacao: 'APROVADO', contratavel: true};
const managedGuide = {id_guia: '21', dados: {...guide, contatos: contacts}, fotos: [], versao: 1, estado: 'RASCUNHO', status_aprovacao: 'PENDENTE'};
const reservation = {id_reserva: '12', codigo_confirmacao: 'HJ-EXEMPLO', status_codigo: 'CONFIRMADA', checkin: day(10), checkout: day(12), quantidade_hospedes: 2, valor_total: '300.00', taxas: '0.00', observacoes: null, data_reserva: stamp(-2), pago_em: stamp(-1), hospedagem: {nome: 'Pousada Exemplo', cidade: 'Ubatuba', uf: 'SP', bairro: 'Centro', checkin_inicio: '14:00', checkout_fim: '12:00'}};
const pending = {...reservation, id_reserva: '13', codigo_confirmacao: 'HJ-EXEMPLO13', status_codigo: 'PENDENTE', pago_em: null};
const booked = (id, offset, paid) => ({id_reserva: id, codigo_confirmacao: 'HJ-EXEMPLO' + id, status_codigo: paid ? 'CONFIRMADA' : 'PENDENTE', checkin: day(offset), checkout: day(offset + 2), quantidade_hospedes: 2, valor_total: '300.00', solicitada_em: stamp(-2), observacoes: null, pago: paid, quartos: [{id_tipo_quarto: '9', nome: 'Duplo Exemplo', quantidade: 1}], hospede: paid ? {nome: 'Pessoa Exemplo', email: 'pessoa@example.test', telefone: '(11) 90000-0000'} : {nome: 'Pessoa'}});
const history = {reservationId: '12', context: {reservationId: '12', source: 'HISTORICO', version: 1, capturedAt: iso(-2), data: {schemaVersion: 1, tipo: 'HOSPEDAGEM', checkin: day(10), checkout: day(12), hospedes: 2, valor: '300.00', taxas: '0.00', itens: [{id: '1', quartoId: '9', hotelId: '7', hotel: 'Pousada Exemplo', quarto: 'Duplo Exemplo', hotelVersao: 1, quartoVersao: 1, quantidade: 1, diaria: '150.00', valor: '300.00', localizacao: {bairro: 'Centro', cidade: 'Ubatuba', uf: 'SP'}, endereco: {bairro: 'Centro', cidade: 'Ubatuba', uf: 'SP', rua: 'Rua Exemplo', numero: '100', complemento: null, cep: '11680000'}, entrada: '14:00', saida: '12:00', fuso: null}], passeio: null}}, incomplete: false, nextCursor: null, items: [{id: 'h1', source: 'RESERVA', status: 'CONFIRMADA', execution: null, label: 'Reserva confirmada', occurredAt: iso(-1), actor: 'Sistema', value: '300.00', simulation: false}, {id: 'h0', source: 'RESERVA', status: 'PENDENTE', execution: null, label: 'Reserva criada', occurredAt: iso(-2), actor: 'Cliente', value: '300.00', simulation: false}]};
const tour = (id, offset, situacao) => ({id_contratacao: id, id_reserva: '9' + id, data_servico: day(offset), horario_inicio: '09:00:00', horario_fim: '12:00:00', valor: '180.00', pessoas: 2, observacoes: 'Exemplo de roteiro cultural.', solicitado_em: stamp(-2), situacao, cliente: {nome: 'Pessoa Exemplo'}});
const refund = {id_estorno: '3', id_reserva: '12', id_pagamento: '5', motivo: 'Pedido de exemplo: o serviço não pôde ser prestado na data combinada.', motivo_decisao: null, versao: 1, valor_centavos: 30000, moeda: 'BRL', decisao: 'SOLICITADA', execucao: 'PENDENTE', erro_codigo: null};
const occurrence = {id_ocorrencia: '4', versao: 1, status: 'ABERTA', tipo_alvo: 'HOTEL', id_usuario_alvo: null, id_hotel_alvo: '7', id_guia_alvo: null, id_reserva: '12', descricao: 'Ocorrência de exemplo registrada para demonstração.', analise: null, historico: []};
const auditEvent = (i, event, domain, result) => ({id: 'e' + i, domain, eventId: String(i), event, result, reason: null, origin: 'API', actor: {id: '1', profile: 'ADMIN'}, entityId: '7', hotelId: '7', subjectId: null, occurredAt: iso(-i / 24), recordedAt: iso(-i / 24), requestId: 'req-' + i, operationId: null, legacy: null});
const auditItems = [auditEvent(1, 'PASSEIO_ACEITO', 'RESERVA', 'SUCESSO'), auditEvent(2, 'RESERVA_CONFIRMADA', 'RESERVA', 'SUCESSO'), auditEvent(3, 'PAGAMENTO_CHECKOUT_INICIADO', 'PAGAMENTO', 'SUCESSO'), auditEvent(4, 'PAGAMENTO_ESTORNO', 'PAGAMENTO', 'SUCESSO')];
const cityImages = JSON.parse(fs.readFileSync(path.join(root, 'frontend/public/images/cities/manifest.json'), 'utf8')).images;
const cities = cityImages.map(c => ({chave: c.key, cidade: c.cidade, uf: c.uf, hoteis: 1}));
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, origin), file = path.resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
});

const click = (page, role, name) => page.getByRole(role, {name, exact: true}).first().click();
const captures = [
  {name: 'login', route: '/login', role: null, title: null},
  {name: 'cadastro', route: '/register', role: null},
  {name: 'cadastro-validacao', route: '/register', role: null, setup: async page => { await page.getByRole('button', {name: 'Criar Conta', exact: true}).click(); }},
  {name: 'recuperar-senha', route: '/forgot-password', role: null},
  {name: 'inicio-cidades', route: '/app/home', role: null, title: 'Escolha seu destino'},
  {name: 'hospedagem', route: '/app/hotel/7', role: null},
  {name: 'reserva-formulario', route: '/app/booking?quarto=9', role: 'CLIENTE', title: 'Reservar quarto', setup: async page => { await page.getByLabel('Check-in', {exact: true}).fill(day(10)); await page.getByLabel('Check-out', {exact: true}).fill(day(12)); }},
  {name: 'minhas-reservas', route: '/app/reservations', role: 'CLIENTE'},
  {name: 'detalhe-reserva', route: '/app/reservations/12', role: 'CLIENTE'},
  {name: 'estorno-cliente', route: '/app/refunds/12', role: 'CLIENTE'},
  {name: 'guias', route: '/app/guides', role: 'CLIENTE'},
  {name: 'perfil-cliente', route: '/app/profile', role: 'CLIENTE'},
  {name: 'ocorrencias', route: '/app/cases', role: 'CLIENTE'},
  {name: 'editar-perfil', route: '/app/edit-profile', role: 'CLIENTE'},
  {name: 'hotel-cadastro', route: '/hotel/cadastrar', role: 'CLIENTE', title: 'Cadastrar minha hospedagem'},
  {name: 'hotel-quartos', route: '/hotel/gerenciar/7', role: 'GESTOR_HOSPEDAGEM', title: 'Gerenciar hospedagem', setup: async page => { await click(page, 'button', 'Quartos'); }},
  {name: 'hotel-reservas', route: '/hotel/gerenciar/7', role: 'GESTOR_HOSPEDAGEM', title: 'Gerenciar hospedagem', setup: async page => { await page.getByRole('navigation', {name: 'Seções do cadastro'}).getByRole('button', {name: 'Reservas', exact: true}).click(); }},
  {name: 'perfil-hotel', route: '/app/profile', role: 'GESTOR_HOSPEDAGEM'},
  {name: 'guia-cadastro-conta', route: '/register/guia', role: null},
  {name: 'guia-ficha', route: '/guia/cadastro', role: 'GUIA'},
  {name: 'guia-agenda', route: '/guia/contratacoes', role: 'GUIA'},
  {name: 'perfil-guia', route: '/app/profile', role: 'GUIA'},
  {name: 'favoritos', route: '/app/favorites', role: 'CLIENTE'},
  {name: 'reserva-pagamento', route: '/app/reservations/13', role: 'CLIENTE'},
  {name: 'reserva-cancelar', route: '/app/reservations', role: 'CLIENTE', setup: async page => { await page.getByRole('button', {name: 'Cancelar reserva'}).first().click(); }},
  {name: 'reserva-pagar', route: '/app/reservations', role: 'CLIENTE', keepScroll: true, setup: async page => { await page.getByRole('button', {name: 'Pagar com Mercado Pago'}).first().scrollIntoViewIfNeeded(); }},
  {name: 'estorno-formulario', route: '/app/refunds/12', role: 'CLIENTE'},
  {name: 'guia-solicitar', route: '/app/guide/21', role: 'CLIENTE', setup: async page => { await page.getByRole('button', {name: 'Solicitar passeio'}).first().click(); }},
  {name: 'sac', route: '/app/home', role: 'CLIENTE', setup: async page => { await page.getByRole('button', {name: 'Abrir chatbot'}).click(); }},
  {name: 'hotel-fotos', route: '/hotel/gerenciar/7', role: 'GESTOR_HOSPEDAGEM', title: 'Gerenciar hospedagem', setup: async page => { await page.getByRole('navigation', {name: 'Seções do cadastro'}).getByRole('button', {name: 'Fotos', exact: true}).click(); }},
  {name: 'hotel-situacao', route: '/hotel/gerenciar/7', role: 'GESTOR_HOSPEDAGEM', title: 'Gerenciar hospedagem', setup: async page => { await page.getByRole('navigation', {name: 'Seções do cadastro'}).getByRole('button', {name: 'Situação', exact: true}).click(); }},
  {name: 'hotel-enderecos', route: '/hotel/gerenciar/7', role: 'GESTOR_HOSPEDAGEM', title: 'Gerenciar hospedagem', setup: async page => { await page.getByRole('navigation', {name: 'Seções do cadastro'}).getByRole('button', {name: 'Endereço', exact: true}).click(); }},
  {name: 'hotel-logs', route: '/app/admin/logs', role: 'GESTOR_HOSPEDAGEM'},
  {name: 'guia-fotos', route: '/guia/fotos', role: 'GUIA'},
  {name: 'guia-situacao', route: '/guia/situacao', role: 'GUIA'},
  {name: 'guia-resumo', route: '/guia/resumo', role: 'GUIA'},
  {name: 'guia-aceite', route: '/guia/contratacoes', role: 'GUIA', keepScroll: true, setup: async page => { await page.getByText('Aguardando sua resposta').first().scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -80)); }},
  {name: 'admin-perfil', route: '/app/profile', role: 'ADMIN'},
  {name: 'admin-cadastros', route: '/app/admin/cadastros', role: 'ADMIN'},
  {name: 'admin-decisoes', route: '/app/admin/workflows', role: 'ADMIN'},
  {name: 'admin-logs', route: '/app/admin/logs', role: 'ADMIN'},
  // Capturas com `post` respondem localmente a uma ação da tela; nada sai do computador.
  {name: 'verificacao-codigo', route: '/login', role: null, post: {'/auth/login': {mfaRequired: true, challenge: 'desafio-ficticio', expiresIn: 300}}, setup: async page => { await page.locator('#login-email').fill('pessoa@example.test'); await page.locator('#login-password').fill('exemplo-local-123'); await click(page, 'button', 'Entrar'); await page.getByRole('heading', {name: 'Verificação em duas etapas'}).waitFor(); }},
  {name: 'nova-senha', route: '/reset-password?token=token-ficticio-de-captura', role: null},
  {name: 'senha-redefinida', route: '/reset-password?token=token-ficticio-de-captura', role: null, post: {'/auth/reset-password': {message: 'ok'}}, setup: async page => { const fields = page.locator('input[type="password"]'); await fields.nth(0).fill('exemplo-local-123'); await fields.nth(1).fill('exemplo-local-123'); await click(page, 'button', 'Salvar nova senha'); await page.getByText('Senha redefinida com sucesso').waitFor(); }},
  {name: 'historico-reserva', route: '/app/reservations/12', role: 'CLIENTE', element: page => page.getByRole('region', {name: 'Histórico registrado', exact: true})},
  {name: 'sac-consulta', route: '/app/home', role: 'CLIENTE', element: page => page.locator('#sac-panel'), post: {'/chatbot/mensagem': {id_atendimento: 1, modo: 'consulta', resposta: 'Situação registrada agora:\nReserva #13: **pendente**. Pagamento: **não registrado**.\nReserva #12: **confirmada**. Pagamento: **aprovado**.', actions: [{label: 'Ver reserva #13', href: '/app/reservations/13'}, {label: 'Ver reserva #12', href: '/app/reservations/12'}]}}, setup: async page => { await click(page, 'button', 'Abrir chatbot'); await click(page, 'button', 'Como está minha reserva?'); await page.getByText('Situação registrada agora').waitFor(); }},
  {name: 'sac-busca', route: '/app/home', role: 'CLIENTE', element: page => page.locator('#sac-panel'), setup: async page => { await click(page, 'button', 'Abrir chatbot'); await click(page, 'button', 'Buscar hospedagem por datas'); const form = page.getByRole('form', {name: 'Buscar hospedagem'}); await form.getByLabel('Cidade').fill('Ubatuba'); await form.getByLabel('Entrada').fill(day(10)); await form.getByLabel('Saída').fill(day(12)); }},
  {name: 'admin-ocorrencia', route: '/app/admin/workflows', role: 'ADMIN', element: page => page.locator('section.card').filter({has: page.getByRole('heading', {name: 'Fila de ocorrências'})}), setup: async page => { await page.getByRole('button', {name: /#4 · HOTEL #7/}).click(); await page.getByLabel('Resultado da análise').waitFor(); }},
];
const devices = {
  web: {viewport: {width: 1280, height: 800}, deviceScaleFactor: 1},
  mobile: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true},
};

(async () => {
  const only = process.argv.slice(2);
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  const records = [], failures = [];
  try {
    for (const item of captures.filter(c => !only.length || only.includes(c.name))) {
      for (const [kind, device] of Object.entries(devices)) {
        const context = await browser.newContext({...device, colorScheme: 'light', locale: 'pt-BR'});
        await context.addInitScript(({role}) => { sessionStorage.setItem('hospedja.onboarding', 'done'); localStorage.setItem('hospedja.onboarding.done', '1'); if (role) sessionStorage.setItem('hospedja.session', 'sessao-ficticia-exclusiva-captura-local'); }, {role: item.role});
        const page = await context.newPage(); const errors = [];
        page.on('pageerror', error => errors.push(error.message)); if (process.env.DOCS_DEBUG) { page.on('requestfailed', r => console.log('FALHA', r.url())); page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text())); }
        await page.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (!url.pathname.startsWith('/api/v1/')) return route.continue();
          if (route.request().method() !== 'GET') {
            const reply = item.post?.[url.pathname.replace('/api/v1', '')];
            if (!reply) throw Error('Captura tentou operacao mutante: ' + url.pathname);
            return route.fulfill({json: url.pathname.includes('/chatbot/') ? reply : {data: reply}});
          }
          const p = url.pathname.replace('/api/v1', ''), send = data => route.fulfill({json: {data}}), page20 = items => send({items, limit: 20, offset: 0, hasMore: false});
          if (p.endsWith('/fotos')) return send({items: [], versao_recurso: 1});
          if (/^\/reservas\/\d+\/historico$/.test(p)) return send({...history, reservationId: p.split('/')[2]});
          if (p === '/usuarios/me') return send({id_usuario: '5', nome: 'Pessoa Exemplo', email: 'pessoa@example.test', telefone: '(11) 90000-0000', data_nascimento: '1990-01-01', tipo_usuario: item.role, status: 'ATIVO'});
          if (p === '/hoteis/cidades') return send({items: cities, total: cities.length, limit: 24, offset: 0, hasMore: false});
          if (p === '/hoteis') return send([hotel]); if (p === '/hoteis/7') return send(hotel);
          if (p === '/quartos') return send([room]); if (p === '/quartos/9') return send(room);
          if (p === '/guias') return send([guide]); if (p.startsWith('/guias/') && p !== '/guias/me' && p !== '/guias/me/contratacoes') return send(guide);
          if (p === '/guias/me') return send(managedGuide);
          if (p === '/guias/me/contratacoes') return send([tour('1', 0, 'PAGA'), tour('2', 4, 'AGUARDANDO_ACEITE'), tour('3', 7, 'AGUARDANDO_PAGAMENTO')]);
          if (p === '/reservas') return send([reservation, pending]); if (p === '/reservas/12') return send(reservation); if (p === '/reservas/13') return send(pending);
          if (p === '/reservas/12/estorno') return send(item.name === 'estorno-cliente' ? refund : null);
          if (p === '/favoritos') return send(item.name === 'favoritos' ? [{id_hotel: '7', data_adicao: stamp(-1)}] : []);
          if (p === '/minhas-hospedagens') return page20([managedHotel]);
          if (p === '/minhas-hospedagens/7') return send(managedHotel);
          if (p === '/minhas-hospedagens/7/quartos') return page20([managedRoom]);
          if (p === '/minhas-hospedagens/7/reservas') return send({hotel, items: [booked('12', 0, true), booked('13', 4, true), booked('14', 6, false)], limite: 100, hoje: day(0), filtros: {de: day(-30), ate: day(180), status: null}});
          if (p === '/solicitacoes-hospedagem') return page20([]);
          if (p === '/admin/cadastros') return page20([{id: '7', dominio: 'HOTEL', nome: 'Pousada Exemplo', estado: 'ENVIADA', versao: 2}, {id: '21', dominio: 'GUIA', nome: 'Guia Exemplo', estado: 'ENVIADA', versao: 1}]);
          if (p === '/admin/estornos') return send([refund]);
          const reviewed = item.name === 'admin-ocorrencia' ? {...occurrence, status: 'PROCEDENTE', versao: 2} : occurrence;
          if (p === '/ocorrencias') return send(item.role === 'ADMIN' ? [reviewed] : []);
          if (p === '/ocorrencias/4') return send(reviewed);
          if (p === '/admin/logs') return send({items: auditItems, nextCursor: null, filters: {}, limit: 30});
          if (p === '/pagamentos/configuracao') return send({habilitado: true, modo_teste: true, provedor: 'MERCADO_PAGO'});
          return send([]);
        });
        await page.goto(origin + '/#' + item.route);
        if (item.title) await page.getByRole('heading', {name: item.title, level: 1, exact: true}).waitFor();
        await page.waitForLoadState('networkidle');
        if (item.setup) { await item.setup(page); await page.waitForLoadState('networkidle'); await page.waitForTimeout(300); }
        await page.evaluate(keep => { document.activeElement?.blur(); if (!keep) window.scrollTo({top: 0, behavior: 'instant'}); }, !!item.keepScroll);
        if (errors.length) failures.push(item.name + '/' + kind + ': ' + errors.join('; '));
        const total = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
        const height = kind === 'web' ? Math.min(Math.max(total, device.viewport.height), 1100) : device.viewport.height;
        await page.setViewportSize({width: device.viewport.width, height}); await page.waitForTimeout(250);
        const target = path.join(output, `${kind}-${item.name}.png`);
        if (item.element) {
          // Recorte do trecho da tela: fica legível no PDF; barras e botões flutuantes não cobrem o recorte.
          await page.addStyleTag({content: 'nav[aria-label="Navegação principal"], [aria-controls="sac-panel"] { visibility: hidden !important; }'});
          await item.element(page).screenshot({path: target});
        } else await page.screenshot({path: target, fullPage: false});
        records.push({file: `${kind}-${item.name}.png`, route: item.route, role: item.role, device: kind});
        await context.close(); console.log('Captura:', kind, item.name);
      }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
  if (!only.length) fs.writeFileSync(path.join(output, 'capturas.json'), JSON.stringify({sourceBuild: 'frontend publicado em b921302', data: 'fictitious', externalNetwork: 'blocked', mutatingApi: 'blocked, exceto respostas simuladas localmente', captures: records}, null, 2) + '\n');
  if (failures.length) console.warn('Avisos:\n' + failures.join('\n'));
})().catch(error => { console.error(error.message); server.close(); process.exitCode = 1; });
