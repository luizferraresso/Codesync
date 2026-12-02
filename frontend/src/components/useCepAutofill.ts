import { useCallback, useEffect, useRef, useState } from 'react';
import { applyCepAddress, cepDigits, fieldList, isCompleteCep, lookupCep, maskCep, type CepConflict, type CepLookup } from '../lib/cep';

export type CepState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'incomplete' }
  | { kind: 'invalid' | 'not-found' | 'unavailable'; stale: boolean }
  | { kind: 'found'; missing: string; conflicts: CepConflict[]; reviewNumber: boolean };

const DEBOUNCE_MS = 300;

/**
 * Preenche rua, bairro, cidade e UF a partir do CEP, sem salvar nada.
 * - Só consulta quando o CEP completo muda por ação do usuário (abrir um endereço salvo não consulta).
 * - Uma consulta por vez: a anterior é cancelada e respostas antigas são ignoradas.
 * - Campos editados à mão desde a troca do CEP nunca são sobrescritos; divergências viram conflito explícito.
 */
export function useCepAutofill({ enabled, values, setValues, onAutoChange, lookup = lookupCep }: {
  enabled: boolean;
  values: Record<string, string>;
  setValues: (next: Record<string, string>) => void;
  onAutoChange: () => void;
  lookup?: typeof lookupCep;
}) {
  const [state, setState] = useState<CepState>({ kind: 'idle' });
  const valuesRef = useRef(values);
  valuesRef.current = values;
  // CEP ao qual o endereço da tela pertence: o salvo ao abrir, depois o último aplicado.
  const baseCep = useRef(enabled ? cepDigits(values.cep || '') : '');
  const manual = useRef(new Set<string>());
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cache = useRef(new Map<string, CepLookup>());
  const lastRequested = useRef(baseCep.current);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    controller.current?.abort();
    controller.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const apply = useCallback((digits: string, result: CepLookup) => {
    const stale = CEP_STALE_FIELDS.some(field => (valuesRef.current[field] || '').trim()) && Boolean(baseCep.current) && baseCep.current !== digits && !CEP_STALE_FIELDS.some(field => manual.current.has(field));
    if (result.status !== 'found') { setState({ kind: result.status, stale }); return; }
    // Mesmo CEP do endereço já salvo: o que está preenchido é preservado e só divergências são apontadas.
    const keep = baseCep.current === digits ? new Set([...manual.current, ...CEP_STALE_FIELDS.filter(field => (valuesRef.current[field] || '').trim())]) : manual.current;
    const outcome = applyCepAddress(valuesRef.current, result.address, keep, baseCep.current);
    baseCep.current = digits;
    setValues(outcome.values);
    if (outcome.filled.length || outcome.missing.length) onAutoChange();
    setState({ kind: 'found', missing: fieldList(outcome.missing), conflicts: outcome.conflicts, reviewNumber: outcome.reviewNumber });
  }, [onAutoChange, setValues]);

  const start = useCallback((digits: string) => {
    cancel();
    lastRequested.current = digits;
    // Os dados digitados para o endereço anterior não protegem o novo: ao trocar de CEP, vale o que for editado daqui em diante.
    if (baseCep.current && baseCep.current !== digits) manual.current.clear();
    const cached = cache.current.get(digits);
    if (cached) { apply(digits, cached); return; }
    setState({ kind: 'loading' });
    const request = new AbortController();
    controller.current = request;
    lookup(digits, { signal: request.signal }).then(result => {
      if (controller.current !== request || cepDigits(valuesRef.current.cep || '') !== digits) return;
      controller.current = null;
      if (result.status === 'found' || result.status === 'not-found' || result.status === 'invalid') cache.current.set(digits, result);
      apply(digits, result);
    }).catch(() => { /* consulta cancelada: resposta antiga descartada */ });
  }, [apply, cancel, lookup]);

  /** Chamado a cada alteração do campo CEP; devolve o valor com máscara. */
  const onCepInput = useCallback((raw: string) => {
    const masked = maskCep(raw);
    const digits = cepDigits(masked);
    if (!enabled) return masked;
    if (timer.current) clearTimeout(timer.current);
    if (!isCompleteCep(digits)) {
      controller.current?.abort(); controller.current = null; lastRequested.current = '';
      setState({ kind: 'idle' });
      return masked;
    }
    if (digits === lastRequested.current && (controller.current || cache.current.has(digits) || digits === baseCep.current)) return masked;
    // Colar o CEP inteiro consulta na hora; na digitação, espera o último dígito assentar.
    const pasted = cepDigits(valuesRef.current.cep || '').length < 7;
    if (pasted) start(digits);
    else { setState({ kind: 'loading' }); timer.current = setTimeout(() => start(digits), DEBOUNCE_MS); }
    return masked;
  }, [enabled, start]);

  const onCepBlur = useCallback(() => {
    const digits = cepDigits(valuesRef.current.cep || '');
    if (enabled && digits && !isCompleteCep(digits)) setState({ kind: 'incomplete' });
  }, [enabled]);

  const onFieldEdit = useCallback((name: string) => { manual.current.add(name); }, []);

  const retry = useCallback(() => {
    const digits = cepDigits(valuesRef.current.cep || '');
    if (!isCompleteCep(digits)) { setState({ kind: 'incomplete' }); return; }
    cache.current.delete(digits);
    start(digits);
  }, [start]);

  /** Conflito resolvido pelo usuário: usar o valor do CEP ou manter o digitado. */
  const resolve = useCallback((conflict: CepConflict, useFound: boolean) => {
    if (useFound) { setValues({ ...valuesRef.current, [conflict.field]: conflict.found }); onAutoChange(); }
    setState(previous => previous.kind === 'found' ? { ...previous, conflicts: previous.conflicts.filter(item => item.field !== conflict.field) } : previous);
  }, [onAutoChange, setValues]);

  return { state, onCepInput, onCepBlur, onFieldEdit, retry, resolve, cancel };
}

const CEP_STALE_FIELDS = ['rua', 'bairro', 'cidade', 'estado'];
