// Consulta de endereço pelo CEP no ViaCEP (https://viacep.com.br), chamado direto do navegador/APK.
// O serviço é público, sem credencial, e responde com CORS liberado. Ele só ajuda a preencher:
// o usuário confere, corrige e salva explicitamente; o backend continua validando o endereço.

export const VIACEP_ORIGIN = 'https://viacep.com.br';
export const CEP_TIMEOUT_MS = 8000;
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

/** Campos que a consulta pode preencher. Número e complemento ficam sempre com o usuário. */
export const CEP_FIELDS = ['rua', 'bairro', 'cidade', 'estado'] as const;
export type CepField = typeof CEP_FIELDS[number];
export type CepAddress = { cep: string } & Record<CepField, string>;
export type CepLookup =
  | { status: 'found'; address: CepAddress }
  | { status: 'invalid' }
  | { status: 'not-found' }
  | { status: 'unavailable'; reason: 'timeout' | 'network' | 'response' };

export const CEP_FIELD_LABELS: Record<CepField, string> = { rua: 'rua', bairro: 'bairro', cidade: 'cidade', estado: 'UF' };
const LIMITS: Record<CepField, number> = { rua: 150, bairro: 100, cidade: 100, estado: 2 };

/** Somente os dígitos, no máximo 8 (aceita colagem com hífen, ponto ou espaços). */
export function cepDigits(value: string): string {
  return String(value ?? '').replace(/\D/g, '').slice(0, 8);
}
/** Máscara 00000-000 aplicada durante a digitação. */
export function maskCep(value: string): string {
  const digits = cepDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}
export const isCompleteCep = (digits: string) => /^\d{8}$/.test(digits);

const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Interpreta o corpo do ViaCEP. `erro` chega como "true" (atual) ou true (versões antigas). */
export function parseViaCep(body: unknown, expected: string): CepLookup {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 'unavailable', reason: 'response' };
  const data = body as Record<string, unknown>;
  if (data.erro === true || data.erro === 'true') return { status: 'not-found' };
  const cep = cepDigits(String(data.cep ?? ''));
  if (cep !== expected) return { status: 'unavailable', reason: 'response' };
  const uf = clean(data.uf, 2).toUpperCase();
  const address: CepAddress = {
    cep,
    rua: clean(data.logradouro, LIMITS.rua),
    bairro: clean(data.bairro, LIMITS.bairro),
    cidade: clean(data.localidade, LIMITS.cidade),
    estado: (UFS as readonly string[]).includes(uf) ? uf : '',
  };
  if (!address.cidade && !address.estado) return { status: 'unavailable', reason: 'response' };
  return { status: 'found', address };
}

export class CepAbortedError extends Error { constructor() { super('Consulta de CEP cancelada'); this.name = 'AbortError'; } }

/**
 * Consulta um CEP completo. Cancelamento pelo chamador rejeita com AbortError (resposta antiga é descartada);
 * timeout, falha de rede e resposta inesperada viram `unavailable`, para o usuário seguir preenchendo à mão.
 */
export async function lookupCep(digits: string, { signal, fetchImpl = fetch, timeoutMs = CEP_TIMEOUT_MS }: { signal?: AbortSignal; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<CepLookup> {
  if (!isCompleteCep(digits)) return { status: 'invalid' };
  if (signal?.aborted) throw new CepAbortedError();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const relay = () => controller.abort();
  signal?.addEventListener('abort', relay, { once: true });
  try {
    const response = await fetchImpl(`${VIACEP_ORIGIN}/ws/${digits}/json/`, { signal: controller.signal, headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (response.status === 400) return { status: 'invalid' };
    if (!response.ok) return { status: 'unavailable', reason: 'response' };
    let body: unknown;
    try { body = await response.json(); } catch { if (signal?.aborted) throw new CepAbortedError(); return { status: 'unavailable', reason: timedOut ? 'timeout' : 'response' }; }
    return parseViaCep(body, digits);
  } catch (error) {
    if (signal?.aborted) throw new CepAbortedError();
    return { status: 'unavailable', reason: timedOut ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}

export type CepConflict = { field: CepField; current: string; found: string };
export type CepApplyResult = {
  values: Record<string, string>;
  filled: CepField[];
  /** Campos que o usuário editou depois de trocar o CEP e que divergem do endereço encontrado: mantidos, à espera de decisão. */
  conflicts: CepConflict[];
  /** Campos que o serviço não informou e que precisam ser preenchidos à mão. */
  missing: CepField[];
  /** O endereço anterior tinha número/complemento: pedir conferência, sem apagar. */
  reviewNumber: boolean;
};

/**
 * Aplica o endereço encontrado sem misturar silenciosamente endereços:
 * - campo editado pelo usuário desde a troca do CEP nunca é sobrescrito; se diverge, vira conflito explícito;
 * - campo vindo do endereço anterior é substituído, ou limpo quando o serviço não informa o novo valor;
 * - número e complemento nunca são alterados.
 */
export function applyCepAddress(current: Record<string, string>, address: CepAddress, editedSinceCep: ReadonlySet<string>, previousCep: string): CepApplyResult {
  const values = { ...current };
  const filled: CepField[] = [], conflicts: CepConflict[] = [], missing: CepField[] = [];
  for (const field of CEP_FIELDS) {
    const now = (current[field] ?? '').trim();
    const found = address[field];
    if (editedSinceCep.has(field) && now) {
      if (found && now.localeCompare(found, 'pt-BR', { sensitivity: 'base' }) !== 0) conflicts.push({ field, current: now, found });
      continue;
    }
    if (found) { values[field] = found; filled.push(field); }
    else { values[field] = ''; missing.push(field); }
  }
  const changedCep = Boolean(previousCep) && previousCep !== address.cep;
  const reviewNumber = changedCep && Boolean((current.numero ?? '').trim() || (current.complemento ?? '').trim());
  return { values, filled, conflicts, missing, reviewNumber };
}

/** Lista legível: "rua, bairro e cidade". */
export function fieldList(fields: readonly CepField[]): string {
  const names = fields.map(field => CEP_FIELD_LABELS[field]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0] ?? '';
}
