import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const city = { tipo: 'CIDADE', cidade: 'Uberlândia', uf: 'MG', bairro: null, hoteis: 1, rotulo: 'Uberlândia, MG' };
const district = { ...city, tipo: 'BAIRRO', bairro: 'Centro', rotulo: 'Centro, Uberlândia - MG' };
const hotel = { id_hotel: '3', nome: 'Pousada Exemplo', descricao: 'Descanso no centro da cidade.', categoria: 'POUSADA', classificacao: 3, comodidades: [], checkin_inicio: '14:00', checkout_fim: '12:00', status: 'ATIVO', localizacao: { bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' } };
const room = { id_tipo_quarto: '9', id_hotel: '3', nome: 'Quarto Jardim', tipo: 'DUPLO', descricao: 'Quarto de teste.', capacidade: 2, quantidade_camas: 2, tamanho_m2: 25, valor_diaria: '150.00', quantidade_disponivel: 5, status: 'DISPONIVEL' };
const recent = { id_pesquisa: '1', cidade: 'Uberlândia', uf: 'MG', bairro: null, checkin: day(10), checkout: day(13), hospedes: 3 };
async function fixture(page: Page, loggedIn = true) {
  const state = { history: [recent], searches: [] as URLSearchParams[], suggestions: [] as string[], saved: [] as any[], conflict: false, failSearch: false, failHistory: false };
  if (loggedIn) await page.addInitScript(() => sessionStorage.setItem('hospedja.session', 'fixture-session-not-real'));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 4173}`) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.replace('/api/v1', '');
    const respond = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
    if (path === '/hoteis/cidades') return respond({items:[{chave:'uberlandia|MG',cidade:city.cidade,uf:'MG',hoteis:1}],total:1,limit:24,offset:0,hasMore:false});
    const error = (status: number, code: string) => route.fulfill({ status, json: { error: { code, message: 'Falha simulada' } } });
    if (path === '/usuarios/me') return respond({ id_usuario: '5', nome: 'Maria Exemplo', email: 'maria@example.test', telefone: null, data_nascimento: null, tipo_usuario: 'CLIENTE', status: 'ATIVO' });
    if (path === '/hoteis/destinos') { state.suggestions.push(url.searchParams.get('q')!); return respond(url.searchParams.get('q') === 'Inexistente' ? [] : [city, district]); }
    if (path === '/pesquisas') {
      if (state.failHistory) return error(503, 'AUDITORIA_INDISPONIVEL');
      if (req.method() === 'DELETE') { state.history = []; return respond({ apagadas: 1 }); }
      if (req.method() === 'POST') { state.saved.push(req.postDataJSON()); state.history = [{ ...req.postDataJSON(), id_pesquisa: '2' }]; return respond(state.history, 201); }
      return respond(state.history);
    }
    if (path === '/hoteis') {
      if (url.searchParams.has('hospedes')) {
        state.searches.push(url.searchParams);
        if (state.failSearch) return error(503, 'INDISPONIVEL');
        return respond([{ ...hotel, oferta: { id_tipo_quarto: '9', nome: room.nome, capacidade: 2, quartos: 2, valor_diaria: '150.00', noites: 3, total: '900.00' } }]);
      }
      return respond([hotel, { ...hotel, id_hotel: '4', nome: 'Hotel Sem Vaga', categoria: 'HOTEL' }]);
    }
    if (path === '/quartos') return respond([room]);
    if (path === '/hoteis/3') return respond(hotel);
    if (path === '/quartos/9') return respond(room);
    if (path === '/guias' || path === '/favoritos') return respond([]);
    if (/\/fotos$/.test(path)) return respond({ items: [] });
    if (path === '/pagamentos/configuracao') return respond({ habilitado: false });
    if (path === '/reservas' && req.method() === 'POST' && state.conflict) return error(409, 'QUARTO_SEM_VAGA');
    return error(404, 'NAO_ENCONTRADO');
  });
  return state;
}
async function openWhere(page: Page, width: number) {
  if (width < 640) await page.getByRole('button', { name: 'Para onde?' }).click();
  await page.getByRole('combobox', { name: 'Onde' }).focus();
}
async function check(page: Page, label: string, info: TestInfo) {
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // O logotipo já é excluído nos specs existentes (contraste de marca é exceção WCAG).
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).exclude('.logo-wordmark').analyze();
  expect(axe.violations).toEqual([]);
  // Um diálogo fixo ocupa o viewport; fullPage também incluiria o conteúdo inerte atrás dele.
  await page.screenshot({ path: info.outputPath(`${label}.png`), fullPage: await page.getByRole('dialog').count() === 0 });
}

for (const width of [360, 1280]) {
  test(`barra, sugestões, histórico e resultado em ${width}px com axe`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await fixture(page);
    await page.goto('/#/app/home');
    await expect(page.getByRole('heading', { name: 'Escolha seu destino', exact: true })).toBeVisible();
    await check(page, 'barra', info);
    await openWhere(page, width);
    await expect(page.getByRole('listbox', { name: 'Buscas recentes' }).getByRole('option')).toHaveCount(1);
    await check(page, 'historico', info);
    await page.getByRole('combobox', { name: 'Onde' }).fill('Uberl');
    await expect(page.getByRole('listbox', { name: 'Destinos' }).getByRole('option')).toHaveCount(2);
    await check(page, 'autocomplete', info);
    await page.getByRole('option', { name: 'Uberlândia, MG', exact: true }).click();
    if (width === 360) await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByLabel('Check-in', { exact: true }).fill(day(10));
    await page.getByLabel('Check-out', { exact: true }).fill(day(13));
    if (width === 360) await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Aumentar hóspedes' }).click({ clickCount: 2 });
    await page.getByRole('button', { name: 'Explorar', exact: true }).click();
    await expect(page.getByRole('heading', { name: /1 hospedagem livre/ })).toBeVisible();
    await expect(page.getByText('R$ 900,00 no total (3 noites)')).toBeVisible();
    await expect(page.getByText('2 quartos', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hotel Sem Vaga' })).toHaveCount(0);
    await expect.poll(() => state.saved.length).toBe(1);
    expect(state.saved[0].hospedes).toBe(3);
    expect(state.searches.at(-1)?.get('checkin')).toBe(day(10));
    await check(page, 'resultado', info);
    // O filtro de categoria continua atuando no resultado retornado pelo servidor.
    await page.getByRole('button', { name: 'Hotéis', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Pousada Exemplo' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Todos', exact: true }).click();
    await page.getByRole('link', { name: /POUSADA Pousada Exemplo/ }).click();
    await page.getByRole('link', { name: 'Ver detalhes', exact: true }).click();
    await page.getByRole('link', { name: 'Reservar este quarto' }).click();
    await expect(page.getByLabel('Check-in', { exact: true })).toHaveValue(day(10));
    await expect(page.getByLabel('Check-out', { exact: true })).toHaveValue(day(13));
    await expect(page.getByLabel('Hóspedes', { exact: true })).toHaveValue('3');
    await expect(page.getByLabel('Quantidade de quartos')).toHaveValue('2');
    state.conflict = true;
    await page.getByRole('button', { name: 'Reservar', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Este quarto não está mais livre nessas datas. Escolha outras datas ou outro quarto.');
    await page.goto('/#/app/home');
    await openWhere(page, width);
    await page.getByRole('option').first().click();
    await expect(page.getByRole('heading', { name: /1 hospedagem livre/ })).toBeVisible();
    await page.getByRole('button', { name: 'Limpar busca', exact: true }).click();
    await openWhere(page, width);
    await page.getByRole('button', { name: 'Limpar histórico' }).click();
    await expect(page.getByRole('option')).toHaveCount(0);
    expect(state.history).toEqual([]);
  });
}

test('autocomplete respeita espera, teclado, Esc e destino inválido; visitante não salva', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const state = await fixture(page, false);
  await page.goto('/#/app/home');
  const input = page.getByRole('combobox', { name: 'Onde' });
  await input.focus();
  await expect(page.getByText('Entre para ver suas buscas recentes')).toBeVisible();
  await input.fill('U'); await page.waitForTimeout(300);
  expect(state.suggestions).toEqual([]);
  await input.fill('Uberl');
  await expect(page.getByRole('option')).toHaveCount(2);
  await input.press('ArrowUp');
  await expect(input).toHaveAttribute('aria-activedescendant', /option-1$/);
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', /option-0$/);
  await input.press('ArrowDown'); await input.press('ArrowUp'); await input.press('Enter');
  await expect(input).toHaveValue('Uberlândia, MG');
  await input.focus(); await input.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await input.fill('Inexistente');
  await expect(page.getByText('Nenhum destino encontrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Explorar', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Escolha um destino da lista');
  await input.fill('Uberl');
  await page.getByLabel('Check-in', { exact: true }).fill(day(10));
  await page.getByLabel('Check-out', { exact: true }).fill(day(13));
  await page.getByRole('button', { name: 'Explorar', exact: true }).click();
  await expect(page.getByRole('heading', { name: /1 hospedagem livre/ })).toBeVisible();
  expect(state.saved).toEqual([]);
  await page.goBack();
  await expect(input).toHaveValue('');
});

test('falha da consulta permite tentar novamente e falha no histórico não bloqueia busca', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const state = await fixture(page);
  state.failHistory = true; state.failSearch = true;
  await page.goto(`/#/app/home?cidade=Uberl%C3%A2ndia&uf=MG&checkin=${day(10)}&checkout=${day(13)}&hospedes=3`);
  await expect(page.getByRole('alert')).toContainText('Falha simulada');
  state.failSearch = false;
  await page.getByRole('button', { name: /Tentar novamente/ }).click();
  await expect(page.getByRole('heading', { name: /1 hospedagem livre/ })).toBeVisible();
  await page.getByRole('button', { name: 'Explorar', exact: true }).click();
  await expect(page.getByText('Busca realizada. Não foi possível salvar no histórico.')).toBeVisible();
});
