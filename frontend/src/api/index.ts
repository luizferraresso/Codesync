
import { Capacitor } from '@capacitor/core';
import { ApiError, createClient } from './client';
import { searchToParams, cityParams, type SearchCriteria } from '../lib/search';

import type {
  User,
  CityPage,
  Registration,
  GuideRegistration,
  GuideRegistrationResult,
  ProfilePatch,
  HotelRecord,
  Destination,
  SearchHistoryItem,
  RoomRecord,
  GuideRecord,
  ReservationRecord,
  ReservationHistory,
  ReservationDraft,
  TourRequest,
  GuideBooking,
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

// O SAC usa um contrato legado sem o envelope { data } das demais rotas.
export type SacMessage = { id_mensagem: string; remetente: 'CLIENTE' | 'BOT' | 'OPERADOR'; conteudo: string; origem: string; data_hora: string };
export type SacHistory = { atendimento: { id_atendimento: string; assunto: string; status: string; data_inicio: string }; mensagens: SacMessage[] };
export type SacAction = { label: string; href: string };
export type SacReply = { id_atendimento: string | number; resposta: string; assunto?: string; modo: string; actions?: SacAction[]; searchRequested?: boolean };

async function sacRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const currentToken = token;
  if (!currentToken) throw new ApiError(401, 'NAO_AUTENTICADO', 'Entre na sua conta para usar o atendimento.');
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Authorization', `Bearer ${currentToken}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${(import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '')}${path}`, {
      ...init, headers, credentials: 'omit', redirect: 'error', signal: init.signal ?? AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'CONEXAO_INDISPONIVEL', 'Não foi possível conectar ao SAC. Tente novamente.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && currentToken === token && ['NAO_AUTENTICADO', 'TOKEN_INVALIDO', 'USUARIO_INATIVO', 'SESSAO_REVOGADA'].includes(body?.error?.code)) {
      setToken(null);
      window.dispatchEvent(new Event('hospedja:unauthorized'));
    }
    throw new ApiError(response.status, 'ERRO_SAC', body?.erro || body?.error?.message || 'Não foi possível concluir o atendimento.');
  }
  if (!body || typeof body !== 'object') throw new ApiError(response.status, 'RESPOSTA_INVALIDA', 'O SAC retornou uma resposta inesperada.');
  return body as T;
}

export const api = {
  reservationHistory: (id: string, cursor?: string, signal?: AbortSignal) => request<ReservationHistory>(
    `/reservas/${encodeURIComponent(id)}/historico${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`, { signal }),
  sacSend: (mensagem: string, idAtendimento?: number, busca?: SearchCriteria) => sacRequest<SacReply>('/chatbot/mensagem', {
    method: 'POST', body: JSON.stringify({ mensagem, ...(idAtendimento === undefined ? {} : { id_atendimento: idAtendimento }), ...(busca ? { busca } : {}) }),
  }),
  sacHistory: (id: number, signal?: AbortSignal) => sacRequest<SacHistory>(`/chatbot/atendimentos/${id}/historico`, { signal }),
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
    request<{ mfaRequired: true; challenge: string; expiresIn: number } | { mfaRequired: false; token: string; user: User }>(
      '/auth/login', json('POST', { email, senha }),
    ),
  verifyMfa: (challenge: string, code: string) =>
    request<{ token: string; user: User }>(
      '/auth/verify-2fa', json('POST', { challenge, code }),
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

  searchHotels: async (criteria: SearchCriteria, signal?: AbortSignal) => {
    const items: HotelRecord[] = [];
    for (let offset = 0; offset <= 1000000; offset += 100) {
      const params = searchToParams(criteria); params.set('limit', '100'); params.set('offset', String(offset));
      const rows = await request<HotelRecord[]>(`/hoteis?${params}`, { signal });
      items.push(...rows); if (rows.length < 100) break;
    }
    return items;
  },
  destinations: (q: string, signal?: AbortSignal, uf?:string) => request<Destination[]>(`/hoteis/destinos?${new URLSearchParams({ q,...(uf?{uf}:{}) })}`, { signal }),
  cities: (criteria:SearchCriteria,offset=0,signal?:AbortSignal)=>{
    const params=cityParams(criteria);params.set('offset',String(offset));params.set('limit','24');
    return request<CityPage>(`/hoteis/cidades?${params}`,{signal});
  },
  searchHistory: () => request<SearchHistoryItem[]>('/pesquisas'),
  saveSearch: (data: SearchCriteria) => request<SearchHistoryItem[]>('/pesquisas', json('POST', { ...Object.fromEntries(searchToParams(data)), hospedes: data.hospedes ?? 1 })),
  clearSearchHistory: () => request<{ apagadas: number }>('/pesquisas', { method: 'DELETE' }),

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

  // Passeio com guia: a mesma chave em cliques repetidos nunca cria outra solicitação.
  requestTour: (data: TourRequest, idempotencyKey: string) =>
    request<ReservationRecord>('/passeios', {
      ...json('POST', data),
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  guideBookings: (signal?: AbortSignal) =>
    request<GuideBooking[]>('/guias/me/contratacoes', { signal }),

  answerBooking: (id: string, action: 'aceitar' | 'recusar' | 'liberar') =>
    request<GuideBooking>(`/guias/me/contratacoes/${encodeURIComponent(id)}/${action}`, { method: 'POST' }),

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
