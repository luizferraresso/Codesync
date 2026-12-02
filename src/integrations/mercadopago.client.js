'use strict';
// Adaptador mínimo da API REST do Mercado Pago (Checkout Pro via Preferences).
// Só o servidor usa o Access Token; nada daqui é devolvido cru ao navegador.
const env = require('../config/env');
const { ApiError } = require('../utils/errors');

const API = 'https://api.mercadopago.com';
const CHECKOUT_HOSTS = new Set(['www.mercadopago.com.br', 'mercadopago.com.br', 'sandbox.mercadopago.com.br']);

function unavailable(code = 'PROVEDOR_INDISPONIVEL') {
  return new ApiError(502, code, 'Mercado Pago indisponivel no momento; tente novamente em instantes');
}

async function call(path, { method = 'GET', body, idempotencyKey } = {}) {
  if (!env.PAYMENTS_ENABLED || !env.MP_ACCESS_TOKEN) throw new ApiError(503, 'PAGAMENTOS_DESATIVADOS', 'Pagamentos indisponiveis');
  const headers = { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
  let response;
  try {
    response = await fetch(API + path, {
      method, headers, redirect: 'error',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(env.MP_TIMEOUT_MS)
    });
  } catch (error) {
    throw unavailable(error?.name === 'TimeoutError' ? 'PROVEDOR_TEMPO_ESGOTADO' : 'PROVEDOR_INDISPONIVEL');
  }
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok || !data || typeof data !== 'object') {
    // Só o status HTTP vai para o log; a resposta do provedor pode conter dados pessoais.
    require('../utils/logger').warn('mercadopago_request_failed', { path: path.split('?')[0], http_status: response.status });
    throw unavailable(response.status === 401 || response.status === 403 ? 'PROVEDOR_CREDENCIAL_INVALIDA' : 'PROVEDOR_RECUSOU');
  }
  return data;
}

function checkoutUrl(preference) {
  for (const candidate of [preference.init_point, preference.sandbox_init_point]) {
    if (typeof candidate !== 'string') continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && CHECKOUT_HOSTS.has(url.hostname) && !url.username && !url.password) return url.href;
    } catch { /* tenta o próximo */ }
  }
  throw unavailable('PROVEDOR_URL_INVALIDA');
}

async function createPreference(preference, idempotencyKey) {
  const data = await call('/checkout/preferences', { method: 'POST', body: preference, idempotencyKey });
  if (typeof data.id !== 'string' || !data.id) throw unavailable('PROVEDOR_RESPOSTA_INVALIDA');
  return { id: data.id, url: checkoutUrl(data) };
}

// Devolve só os campos usados na conferência, sem dados do pagador ou do cartão.
function sanitizePayment(p) {
  return {
    id: p.id === undefined || p.id === null ? null : String(p.id),
    status: typeof p.status === 'string' ? p.status : null,
    transaction_amount: p.transaction_amount,
    currency_id: p.currency_id,
    external_reference: p.external_reference,
    live_mode: p.live_mode,
    collector_id: p.collector_id === undefined || p.collector_id === null ? null : String(p.collector_id),
    payment_type_id: p.payment_type_id,
    payment_method_id: p.payment_method_id,
    date_approved: p.date_approved || null
  };
}

async function searchPayments(externalReference) {
  const query = new URLSearchParams({ external_reference: externalReference, sort: 'date_created', criteria: 'desc', limit: '30' });
  const data = await call(`/v1/payments/search?${query}`);
  if (!Array.isArray(data.results)) throw unavailable('PROVEDOR_RESPOSTA_INVALIDA');
  return data.results.filter(item => item && typeof item === 'object').map(sanitizePayment);
}

module.exports = { createPreference, searchPayments, checkoutUrl, CHECKOUT_HOSTS };
