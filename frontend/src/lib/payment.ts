// Regras puras do pagamento no navegador (testadas em tests/payment.test.mjs).

// Mesmos hosts aceitos pelo backend: o navegador só sai do HospedJá para o checkout oficial.
const CHECKOUT_HOSTS = ['www.mercadopago.com.br', 'mercadopago.com.br', 'sandbox.mercadopago.com.br'];
export function safeCheckoutUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && CHECKOUT_HOSTS.includes(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

// UUID v4 para o cabeçalho Idempotency-Key (randomUUID só existe em contexto seguro).
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const MAX_NIGHTS = 30;
export const nightsBetween = (checkin: string, checkout: string) =>
  Math.round((Date.parse(checkout + 'T00:00:00Z') - Date.parse(checkin + 'T00:00:00Z')) / 86400000);

// Só uma estimativa para a tela: o valor cobrado é sempre o calculado pelo servidor.
export function estimate(daily: string | number, checkin: string, checkout: string, rooms: number) {
  const nights = nightsBetween(checkin, checkout);
  if (!Number.isFinite(nights) || nights < 1 || !Number.isFinite(Number(daily))) return null;
  return { nights, total: (Math.round(Number(daily) * 100) * nights * rooms) / 100 };
}
