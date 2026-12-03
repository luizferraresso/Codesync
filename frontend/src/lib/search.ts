export type SearchCriteria = { cidade?: string; uf?: string; bairro?: string | null; checkin?: string; checkout?: string; hospedes?: number };
type DestinationOption=SearchCriteria&{tipo:'CIDADE'|'BAIRRO';cidade:string;uf:string;rotulo:string};
export const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const keys = ['cidade', 'uf', 'bairro', 'checkin', 'checkout', 'hospedes'] as const;
export function parseSearch(params: URLSearchParams): SearchCriteria {
  const result: SearchCriteria = {};
  for (const key of keys) if (params.has(key)) {
    if (key === 'hospedes') result.hospedes = Number(params.get(key));
    else result[key] = key === 'uf' ? params.get(key)!.trim().toUpperCase() : params.get(key)!.trim();
  }
  return result;
}
export function searchToParams(data: SearchCriteria) {
  const params = new URLSearchParams();
  for (const key of keys) if (data[key] !== undefined && data[key] !== null && data[key] !== '') params.set(key, String(data[key]));
  return params;
}
const validDate = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
export function searchError(data: SearchCriteria, now = Date.now()): string | null {
  for (const key of ['cidade', 'bairro'] as const) {
    const value = data[key]?.trim();
    if (value != null && (value.length < 2 || value.length > 70 || !/^[\p{L}\p{N} .'()-]+$/u.test(value))) return 'Escolha um destino da lista';
  }
  if ((data.uf || data.bairro) && !data.cidade) return 'Informe a cidade.';
  if (data.uf !== undefined && !/^[A-Z]{2}$/.test(data.uf.trim().toUpperCase())) return 'Escolha uma UF válida.';
  if (data.hospedes !== undefined && (!Number.isInteger(data.hospedes) || data.hospedes < 1 || data.hospedes > 50)) return 'Informe de 1 a 50 hóspedes.';
  if ((data.checkin !== undefined) !== (data.checkout !== undefined)) return 'Informe check-in e check-out juntos.';
  if (data.checkin !== undefined && data.checkout !== undefined) {
    if (!validDate(data.checkin) || !validDate(data.checkout)) return 'Informe datas válidas.';
    if (data.checkin <= new Date(now).toISOString().slice(0, 10)) return 'O check-in deve ser a partir de amanhã.';
    if (data.checkin > new Date(now + 365 * 86400000).toISOString().slice(0, 10)) return 'Escolha o check-in em até 365 dias.';
    const nights = (Date.parse(data.checkout) - Date.parse(data.checkin)) / 86400000;
    if (nights <= 0) return 'O check-out deve ser depois do check-in.';
    if (nights > 30) return 'Escolha um período de até 30 noites.';
  }
  return null;
}
export const placeLabel = (data: SearchCriteria) => data.cidade ? `${data.bairro ? `${data.bairro}, ` : ''}${data.cidade}${data.uf ? `, ${data.uf}` : ''}` : 'Qual cidade ou bairro?';
const dateLabel = (day: string) => day.split('-').reverse().join('/');
export const periodLabel = (data: SearchCriteria) => data.checkin && data.checkout ? `${dateLabel(data.checkin)} → ${dateLabel(data.checkout)}` : 'Escolha as datas';
export const guestsLabel = (guests = 1) => `${guests} ${guests === 1 ? 'hóspede' : 'hóspedes'}`;
export function bookingQuery(data: SearchCriteria) {
  return searchToParams({ checkin: data.checkin, checkout: data.checkout, hospedes: data.hospedes }).toString();
}
export function destinationTerm(text:string) {
  const match=/^(.*?)(?:,|\s+-)\s*([A-Za-z]{2})$/.exec(text.trim());
  return {term:match?match[1].trim():text.trim(),uf:match?match[2].toUpperCase():undefined};
}
// Texto livre nunca escolhe silenciosamente a primeira cidade de uma lista ambígua.
export function resolveDestination<T extends DestinationOption>(text:string,items:T[]):T|null {
  const {term,uf}=destinationTerm(text),needle=normalize(term);
  const options=items.filter(item=>!uf||item.uf===uf);
  const exact=options.filter(item=>normalize(placeLabel(item))===normalize(text)||normalize(item.rotulo)===normalize(text)
    ||normalize(item.tipo==='CIDADE'?item.cidade:item.bairro||'')===needle);
  const matches=exact.length?exact:options.filter(item=>item.tipo==='CIDADE'&&normalize(item.cidade).includes(needle));
  const fallback=matches.length?matches:options.filter(item=>item.tipo==='BAIRRO'&&normalize(item.bairro||'').includes(needle));
  const unique=[...new Map(fallback.map(item=>[`${normalize(item.cidade)}|${item.uf}|${normalize(item.bairro||'')}`,item])).values()];
  return unique.length===1?unique[0]:null;
}
export function cityParams(data:SearchCriteria) {
  return searchToParams({checkin:data.checkin,checkout:data.checkout,hospedes:data.hospedes});
}
