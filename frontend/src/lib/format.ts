export const money = (value: string | number) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const shortDate = (value: string) => {
  const date = value.slice(0, 10).split('-');
  return date.length === 3 ? `${date[2]}/${date[1]}/${date[0]}` : value;
};
export function amenitiesOf(value: string[] | string | null): string[] {
  if (Array.isArray(value)) return value.filter(x => typeof x === 'string');
  if (typeof value !== 'string') return [];
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string') : []; }
  catch { return []; }
}

const count = (value: number) => value.toLocaleString('pt-BR');
/** "1 cama", "2 camas": plural natural sem "(s)". */
export function plural(value: number | string | null | undefined, one: string, many: string): string {
  const n = Number(value);
  return Number.isFinite(n) ? `${count(n)} ${n === 1 ? one : many}` : '';
}
/** "55 m²", "18,5 m²". */
export function area(value: number | string | null | undefined): string {
  const n = Number(value);
  return value != null && value !== '' && Number.isFinite(n) && n > 0 ? `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²` : '';
}
/** Fatos do quarto em texto natural, na ordem usada para comparar opções. */
export function roomFacts(room: { capacidade?: number | string | null; quantidade_camas?: number | string | null; tamanho_m2?: number | string | null }): string[] {
  return [room.capacidade ? `Até ${plural(room.capacidade, 'hóspede', 'hóspedes')}` : '', room.quantidade_camas ? plural(room.quantidade_camas, 'cama', 'camas') : '', area(room.tamanho_m2)].filter(Boolean);
}
/** "Centro · Uberaba – MG"; vazio quando a API não informa a localização. */
export function placeOf(location: { bairro?: string | null; cidade?: string | null; uf?: string | null } | null | undefined): string {
  if (!location?.cidade || !location.uf) return '';
  return [location.bairro, `${location.cidade} – ${location.uf}`].filter(Boolean).join(' · ');
}
/** Menor diária publicada de uma hospedagem, ou null. */
export function lowestRate(rooms: { id_hotel: string | number; valor_diaria: string | number }[], hotelId: string | number): number | null {
  const prices = rooms.filter(room => String(room.id_hotel) === String(hotelId)).map(room => Number(room.valor_diaria)).filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : null;
}
export type ReservationState = { label: string; tone: 'draft' | 'pending' | 'confirmed' | 'cancelled' | 'other'; help: string };
/** Situação da reserva em linguagem do usuário. Rascunho = sem quarto/valor; pendente = aguardando pagamento. */
export function reservationState(status: string, total: string | number | null | undefined): ReservationState {
  const priced = Number(total) > 0;
  if (status === 'PENDENTE' && !priced) return { label: 'Rascunho', tone: 'draft', help: 'Datas salvas, sem quarto escolhido. Nada foi reservado ou cobrado.' };
  if (status === 'PENDENTE') return { label: 'Aguardando pagamento', tone: 'pending', help: 'A reserva só é confirmada depois que o pagamento for aprovado.' };
  if (status === 'CONFIRMADA') return { label: 'Confirmada', tone: 'confirmed', help: 'Pagamento aprovado e reserva confirmada.' };
  if (status === 'CANCELADA') return { label: 'Cancelada', tone: 'cancelled', help: 'Esta reserva foi cancelada.' };
  const label = status ? status.charAt(0) + status.slice(1).toLocaleLowerCase('pt-BR').replaceAll('_', ' ') : 'Sem situação';
  return { label, tone: 'other', help: 'Consulte os detalhes desta reserva.' };
}
/** Situação do passeio com guia (derivada no servidor) em linguagem do usuário. */
export function tourState(situacao: string, viewer: 'cliente' | 'guia' = 'cliente'): ReservationState {
  const guide = viewer === 'guia';
  if (situacao === 'AGUARDANDO_ACEITE') return { label: guide ? 'Nova solicitação' : 'Aguardando aceite do guia', tone: 'pending',
    help: guide ? 'Aceite para reservar esta data ou recuse se não puder atender.' : 'O guia ainda vai responder. Nada foi cobrado.' };
  if (situacao === 'AGUARDANDO_PAGAMENTO') return { label: guide ? 'Aceito · aguardando pagamento' : 'Aceito: pague para confirmar', tone: 'pending',
    help: guide ? 'A data está reservada para este cliente. O passeio é confirmado quando o pagamento for aprovado.' : 'O guia aceitou. Pague pelo Mercado Pago para confirmar o passeio.' };
  if (situacao === 'PAGA') return { label: 'Confirmado', tone: 'confirmed', help: guide ? 'Pagamento aprovado. Combine o encontro com o cliente pelos contatos abaixo.' : 'Pagamento aprovado. Combine o encontro com o guia pelos contatos abaixo.' };
  if (situacao === 'VENCIDA') return { label: 'Data passada', tone: 'other', help: 'A data do passeio já passou sem confirmação.' };
  return { label: guide ? 'Encerrada' : 'Cancelado', tone: 'cancelled', help: guide ? 'Solicitação recusada, liberada ou cancelada.' : 'Passeio recusado pelo guia ou cancelado.' };
}
/** Horário opcional do passeio (HH:MM). */
export function timeRange(start?: string | null, end?: string | null): string {
  const hhmm = (value?: string | null) => (value ? value.slice(0, 5) : '');
  if (start && end) return `${hhmm(start)} às ${hhmm(end)}`;
  if (start) return `a partir das ${hhmm(start)}`;
  return end ? `até ${hhmm(end)}` : 'horário a combinar';
}
