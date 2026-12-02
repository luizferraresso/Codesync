
import { Capacitor } from '@capacitor/core';
import { createClient } from './client';

import type {
  User,
  Registration,
  GuideRegistration,
  GuideRegistrationResult,
  ProfilePatch,
  HotelRecord,
  RoomRecord,
  GuideRecord,
  ReservationRecord,
  ReservationDraft,
  CheckoutResult,
  PaymentState,
  PaymentConfig,
  AuditFilters,
  AuditPage,
  AuditDetail,
  LegacyAuditFilters,
  LegacyAuditPage,
  LegacyAuditEvent,
} from './types';

// Somente o token é guardado; senhas e documentos nunca são persistidos.
// No app Android o token fica no armazenamento privado do app (sessão
// mantida ao fechar/abrir); no navegador continua apenas na aba.
const storageKey = 'hospedja.session';
const store = (): Storage =>
  Capacitor.isNativePlatform() ? localStorage : sessionStorage;

function readToken() {
  try {
    return store().getItem(storageKey);
  } catch {
    return null;
  }
}

let token = readToken();

export function setToken(next: string | null) {
  token = next;

  try {
    if (next) {
      store().setItem(storageKey, next);
    } else {
      store().removeItem(storageKey);
    }
  } catch {
    // Sessão mantida apenas em memória.
  }
}

export const hasToken = () => Boolean(token);

export const request = createClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  getToken: () => token,
  onUnauthorized: usedToken => {
    if (usedToken !== token) return;

    setToken(null);
    window.dispatchEvent(new Event('hospedja:unauthorized'));
  },
});

// Somente a origem configurada da API recebe a credencial para imagens privadas.
export function resolveMediaUrl(value: string) {
  const base = new URL(import.meta.env.VITE_API_BASE_URL || '/api/v1', window.location.origin);
  const result = new URL(value, base.origin);
  if (result.origin !== base.origin || !['http:', 'https:'].includes(result.protocol)) throw new Error('Endereço de imagem inválido.');
  return result.href;
}

export async function readMedia(value: string, signal: AbortSignal) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(resolveMediaUrl(value), {headers,signal,credentials:'omit',cache:'no-store',redirect:'error'});
  if (!response.ok) throw new Error('Não foi possível carregar a imagem.');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('Imagem inválida.');
  return blob;
}

const json = (method: string, body: unknown) => ({
  method,
  body: JSON.stringify(body),
});

async function listAll<T>(
  resource: string,
  signal?: AbortSignal,
): Promise<T[]> {
  const items: T[] = [];

  for (let offset = 0; offset <= 1000000; offset += 100) {
    const page = await request<T[]>(
      `/${resource}?limit=100&offset=${offset}`,
      { signal },
    );

    items.push(...page);

    if (page.length < 100) break;
  }

  return items;
}

export const api = {
  legacyLogs: (filters: LegacyAuditFilters, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') query.set(key, String(value));
    return request<LegacyAuditPage>('/admin/logs/legacy?' + query.toString(), { signal });
  },
  legacyLogDetail: (id: string, signal?: AbortSignal) =>
    request<LegacyAuditEvent>('/admin/logs/legacy/' + encodeURIComponent(id), { signal }),
  logs: (filters: AuditFilters, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') query.set(key, String(value));
    return request<AuditPage>('/admin/logs?' + query.toString(), { signal });
  },
  logDetail: (domain: string, eventId: string, signal?: AbortSignal) =>
    request<AuditDetail>('/admin/logs/' + encodeURIComponent(domain) + '/' + encodeURIComponent(eventId), { signal }),
  login: (email: string, senha: string) =>
    request<{ token: string; user: User }>(
      '/auth/login',
      json('POST', { email, senha }),
    ),

  register: (data: Registration) =>
    request<User>('/auth/register', json('POST', data)),

  registerGuide: (data: GuideRegistration) =>
    request<GuideRegistrationResult>(
      '/auth/register/guide',
      json('POST', data),
    ),

  me: () => request<User>('/usuarios/me'),

  updateProfile: (data: ProfilePatch) =>
    request<User>('/usuarios/me', json('PATCH', data)),

  changePassword: (atual: string, nova: string) =>
    request<void>(
      '/auth/password',
      json('PATCH', { atual, nova }),
    ),

  hotels: (signal?: AbortSignal) =>
    listAll<HotelRecord>('hoteis', signal),

  hotel: (id: string, signal?: AbortSignal) =>
    request<HotelRecord>(
      `/hoteis/${encodeURIComponent(id)}`,
      { signal },
    ),

  rooms: (signal?: AbortSignal) =>
    listAll<RoomRecord>('quartos', signal),

  guides: (signal?: AbortSignal) =>
    listAll<GuideRecord>('guias', signal),

  guide: (id: string, signal?: AbortSignal) =>
    request<GuideRecord>(
      `/guias/${encodeURIComponent(id)}`,
      { signal },
    ),

  reservations: () =>
    request<ReservationRecord[]>('/reservas'),

  createDraft: (data: ReservationDraft) =>
    request<ReservationRecord>(
      '/reservas',
      json('POST', data),
    ),

  reservation: (id: string, signal?: AbortSignal) =>
    request<ReservationRecord>(`/reservas/${encodeURIComponent(id)}`, { signal }),

  room: (id: string, signal?: AbortSignal) =>
    request<RoomRecord>(`/quartos/${encodeURIComponent(id)}`, { signal }),

  paymentConfig: (signal?: AbortSignal) =>
    request<PaymentConfig>('/pagamentos/configuracao', { signal }),

  // A chave identifica o clique: repetir a mesma tentativa nunca cria outra cobrança.
  startCheckout: (id: string, idempotencyKey: string) =>
    request<CheckoutResult>(`/reservas/${encodeURIComponent(id)}/checkout`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  paymentStatus: (id: string, signal?: AbortSignal) =>
    request<PaymentState>(`/reservas/${encodeURIComponent(id)}/pagamento`, { signal }),

  cancelDraft: (id: string) =>
    request<{ status: string }>(
      `/reservas/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),

  favorites: (signal?: AbortSignal) =>
    request<{ id_hotel: string; data_adicao: string }[]>('/favoritos', { signal }),

  setFavorite: (hotelId: string, favorite: boolean) =>
    request<{ id_hotel: string; favorito: boolean }>(
      `/favoritos/${encodeURIComponent(hotelId)}`,
      { method: favorite ? 'PUT' : 'DELETE' },
    ),
};
