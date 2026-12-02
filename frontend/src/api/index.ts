
import { createClient, ApiError } from './client';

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
} from './types';

// Somente o token da aba é guardado;
// senhas e documentos nunca são persistidos no navegador.
const storageKey = 'hospedja.session';

function readToken() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

let token = readToken();

export function setToken(next: string | null) {
  token = next;

  try {
    if (next) {
      sessionStorage.setItem(storageKey, next);
    } else {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // Sessão mantida apenas em memória.
  }
}

export const hasToken = () => Boolean(token);

const request = createClient({
  baseUrl: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  getToken: () => token,
  onUnauthorized: usedToken => {
    if (usedToken !== token) return;

    setToken(null);
    window.dispatchEvent(new Event('hospedja:unauthorized'));
  },
});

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
export type SacReply = { id_atendimento: string | number; resposta: string; assunto?: string; modo: string };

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
    if (response.status === 401 && currentToken === token) {
      setToken(null);
      window.dispatchEvent(new Event('hospedja:unauthorized'));
    }
    throw new ApiError(response.status, 'ERRO_SAC', body?.erro || body?.error?.message || 'Não foi possível concluir o atendimento.');
  }
  return body as T;
}

export const api = {
  sacSend: (mensagem: string, idAtendimento?: number) => sacRequest<SacReply>('/chatbot/mensagem', {
    method: 'POST', body: JSON.stringify({ mensagem, ...(idAtendimento === undefined ? {} : { id_atendimento: idAtendimento }) }),
  }),
  sacHistory: (id: number, signal?: AbortSignal) => sacRequest<SacHistory>(`/chatbot/atendimentos/${id}/historico`, { signal }),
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

  cancelDraft: (id: string) =>
    request<{ status: string }>(
      `/reservas/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
};
