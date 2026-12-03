// Apoio às telas depois da reserva: datas legíveis, endereço, link de mapa, arquivo de calendário (.ics),
// linha do tempo e agrupamentos de agenda. Tudo no navegador, sem serviço externo nem chave de API.

const DAY = 86400000;
const iso = (value: string) => value.slice(0, 10);
const utc = (value: string) => new Date(`${iso(value)}T00:00:00Z`);

/** Data local do aparelho em AAAA-MM-DD (o "hoje" do usuário, não o UTC). */
export function localToday(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function addDays(date: string, days: number): string {
  return new Date(utc(date).getTime() + days * DAY).toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / DAY);
}

const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const dayMonthFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const clean = (text: string) => text.replace(/\.$/, '').replace(/\. de /, ' de ');

/** "sex" e "15 de jan" para o cartão de datas. */
export function dateParts(value: string): { weekday: string; day: string } {
  const date = utc(value);
  return { weekday: clean(weekdayFmt.format(date)), day: clean(dayMonthFmt.format(date).replace('.', '')) };
}
/** "sexta-feira, 15 de janeiro de 2099". */
export const longDate = (value: string) => longFmt.format(utc(value));

/** "14h", "14h30"; vazio sem horário. */
export function clock(value?: string | null): string {
  const match = value ? /^(\d{2}):(\d{2})/.exec(value) : null;
  if (!match) return '';
  return `${Number(match[1])}h${match[2] === '00' ? '' : match[2]}`;
}

/** "Hoje", "Amanhã", "Em 5 dias", "Há 2 dias". */
export function relativeDay(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  return diff > 1 ? `Em ${diff} dias` : `Há ${-diff} dias`;
}

export type Address = { rua: string; numero: string; complemento?: string | null; bairro?: string | null; cidade: string; uf: string; cep?: string | null };
export type Place = { bairro?: string | null; cidade: string; uf: string };

const cep = (value?: string | null) => (value && /^\d{8}$/.test(value) ? `${value.slice(0, 5)}-${value.slice(5)}` : value || '');
/** Endereço em duas linhas: "Rua X, 100 – apto 2" e "Centro, Uberlândia – MG, 38400-000". */
export function addressLines(address: Address): [string, string] {
  const street = [`${address.rua}, ${address.numero}`, address.complemento].filter(Boolean).join(' – ');
  const city = [address.bairro, `${address.cidade} – ${address.uf}`].filter(Boolean).join(', ');
  return [street, [city, cep(address.cep)].filter(Boolean).join(', ')];
}

/** Link de busca do Google Maps (sem API nem chave): abre no app de mapas ou no navegador. */
export function mapsUrl(name: string, address: Address | null, place?: Place | null): string | null {
  const parts = address ? [name, ...addressLines(address)] : place ? [name, place.bairro, `${place.cidade} - ${place.uf}`] : [];
  const query = parts.filter(Boolean).join(', ');
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
}

// ---------- Calendário (.ics, RFC 5545) ----------
export type CalendarEvent = {
  uid: string; title: string; start: string; end: string;
  startTime?: string | null; endTime?: string | null; location?: string; description?: string;
};
const icsText = (value: string) => value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (value: string) => iso(value).replace(/-/g, '');
const icsTime = (value: string) => `${value.slice(0, 2)}${value.slice(3, 5)}00`;
// Linhas de no máximo 75 octetos, continuadas com espaço (sem partir caracteres UTF-8).
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '', size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > (out.length ? 74 : 75)) { out.push(current); current = ''; size = 0; }
    current += char; size += bytes;
  }
  out.push(current);
  return out.join('\r\n ');
}
const validTime = (value?: string | null): value is string => Boolean(value && /^\d{2}:\d{2}/.test(value));

/** Evento em horário local "flutuante" (sem fuso) ou dia inteiro quando não há horário. */
export function calendarFile(event: CalendarEvent, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const timed = validTime(event.startTime) && validTime(event.endTime) && (event.start !== event.end || event.endTime! > event.startTime!);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HospedJa//Reservas//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${icsText(event.uid)}`, `DTSTAMP:${stamp}`,
    ...(timed ? [`DTSTART:${icsDate(event.start)}T${icsTime(event.startTime!)}`, `DTEND:${icsDate(event.end)}T${icsTime(event.endTime!)}`]
      : [`DTSTART;VALUE=DATE:${icsDate(event.start)}`, `DTEND;VALUE=DATE:${icsDate(event.end > event.start ? event.end : addDays(event.start, 1))}`]),
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${icsText(event.description)}`] : []),
    'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Baixa o .ics (o sistema oferece abrir na agenda). */
export function downloadCalendar(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = fileName; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Linha do tempo da reserva ----------
export type StepState = 'done' | 'current' | 'upcoming' | 'cancelled';
export type TimelineStep = { key: 'solicitada' | 'paga' | 'checkin' | 'concluida'; label: string; state: StepState; detail: string };

/** Solicitada → Paga → Check-in → Concluída. Check-in e conclusão são previstos pelas datas (não há registro do hotel). */
export function stayTimeline(input: { status: string; checkin: string; checkout: string; solicitadaEm?: string | null; pagoEm?: string | null }, today: string): TimelineStep[] {
  const { status } = input;
  const checkin = iso(input.checkin), checkout = iso(input.checkout);
  const cancelled = status === 'CANCELADA';
  const paid = ['CONFIRMADA', 'CONCLUIDA'].includes(status);
  const finished = status === 'CONCLUIDA';
  const when = (value?: string | null) => (value ? `${iso(value).split('-').reverse().join('/')}` : '');
  const steps: TimelineStep[] = [
    { key: 'solicitada', label: 'Reserva feita', state: 'done', detail: when(input.solicitadaEm) },
    { key: 'paga', label: 'Pagamento aprovado', state: paid || status === 'NAO_COMPARECEU' ? 'done' : cancelled ? 'cancelled' : 'current',
      detail: paid || status === 'NAO_COMPARECEU' ? when(input.pagoEm) || 'Confirmada' : cancelled ? 'Reserva cancelada' : 'Aguardando pagamento' },
    { key: 'checkin', label: 'Check-in previsto', state: cancelled ? 'cancelled' : paid && !finished ? 'current' : 'upcoming',
      detail: `Previsto para ${when(checkin)}${paid && today >= checkin ? ' · chegada não registrada' : ''}` },
    { key: 'concluida', label: finished ? 'Conclusão registrada' : 'Check-out previsto', state: cancelled ? 'cancelled' : finished ? 'done' : 'upcoming',
      detail: finished ? 'Conclusão registrada no sistema' : `Saída em ${when(checkout)}${paid && today >= checkout ? ' · saída não registrada' : ''}` }
  ];
  if (status === 'NAO_COMPARECEU') { steps[2] = { ...steps[2], state: 'cancelled', detail: 'Hóspede não compareceu' }; steps[3] = { ...steps[3], state: 'cancelled', detail: '' }; }
  return steps;
}

export type TourStep = { key: 'solicitado' | 'aceito' | 'pago' | 'passeio'; label: string; state: StepState; detail: string };
/** Passeio: Solicitado → Aceito pelo guia → Pago → Dia do passeio. */
export function tourTimeline(situacao: string, date: string, today: string): TourStep[] {
  const closed = situacao === 'CANCELADA' || situacao === 'VENCIDA';
  const accepted = ['AGUARDANDO_PAGAMENTO', 'PAGA'].includes(situacao);
  const paid = situacao === 'PAGA';
  const done = paid && iso(date) < today;
  const day = iso(date).split('-').reverse().join('/');
  return [
    { key: 'solicitado', label: 'Passeio solicitado', state: 'done', detail: '' },
    { key: 'aceito', label: 'Aceito pelo guia', state: accepted ? 'done' : closed ? 'cancelled' : 'current',
      detail: accepted ? '' : situacao === 'VENCIDA' ? 'Data passou sem resposta' : closed ? 'Recusado ou cancelado' : 'Aguardando resposta do guia' },
    { key: 'pago', label: 'Pagamento aprovado', state: paid ? 'done' : closed ? 'cancelled' : accepted ? 'current' : 'upcoming', detail: paid ? 'Confirmado' : '' },
    { key: 'passeio', label: 'Data prevista do passeio', state: closed ? 'cancelled' : paid ? 'current' : 'upcoming', detail: day + (done ? ' · realização não registrada' : '') }
  ];
}

// ---------- Agendas ----------
/** Agenda do guia: hoje, aguardando resposta, próximos (aceitos/pagos) e encerrados. */
export function guideAgenda<T extends { data_servico: string; situacao: string }>(items: T[], today: string) {
  const byDate = (a: T, b: T) => iso(a.data_servico).localeCompare(iso(b.data_servico));
  const active = (item: T) => ['PAGA', 'AGUARDANDO_PAGAMENTO'].includes(item.situacao);
  return {
    hoje: items.filter(item => iso(item.data_servico) === today && active(item)).sort(byDate),
    aguardando: items.filter(item => item.situacao === 'AGUARDANDO_ACEITE' && iso(item.data_servico) > today).sort(byDate),
    proximos: items.filter(item => iso(item.data_servico) > today && active(item)).sort(byDate),
    encerrados: items.filter(item => iso(item.data_servico) < today || ['CANCELADA', 'VENCIDA'].includes(item.situacao)
      || (iso(item.data_servico) === today && !active(item))).sort((a, b) => byDate(b, a))
  };
}

/** Reservas do hotel: chegadas e saídas de hoje e próximas chegadas pagas (padrão: 14 dias). */
export function hotelAgenda<T extends { checkin: string; checkout: string; status_codigo: string }>(items: T[], today: string, days = 14) {
  const live = items.filter(item => ['CONFIRMADA', 'CONCLUIDA'].includes(item.status_codigo));
  const limit = addDays(today, days);
  return {
    chegadasHoje: live.filter(item => iso(item.checkin) === today),
    saidasHoje: live.filter(item => iso(item.checkout) === today),
    hospedados: live.filter(item => iso(item.checkin) < today && iso(item.checkout) > today),
    proximas: live.filter(item => iso(item.checkin) > today && iso(item.checkin) <= limit).sort((a, b) => iso(a.checkin).localeCompare(iso(b.checkin)))
  };
}
