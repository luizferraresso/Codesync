import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addressLines, calendarFile, clock, dateParts, daysBetween, guideAgenda, hotelAgenda, localToday, longDate, mapsUrl, relativeDay, stayTimeline, tourTimeline } from '../src/lib/stay.ts';

test('datas legíveis com dia da semana, horários e contagem relativa', () => {
  assert.deepEqual(dateParts('2099-01-15'), { weekday: 'qui', day: '15 de jan' });
  assert.deepEqual(dateParts('2099-05-01T00:00:00'), { weekday: 'sex', day: '1 de mai' });
  assert.match(longDate('2099-01-15'), /quinta-feira, 15 de janeiro de 2099/);
  assert.equal(clock('14:00:00'), '14h');
  assert.equal(clock('09:30'), '9h30');
  assert.equal(clock(null), '');
  assert.equal(clock('xx'), '');
  assert.equal(addDays('2099-12-31', 1), '2100-01-01');
  assert.equal(daysBetween('2099-01-01', '2099-01-04'), 3);
  assert.equal(relativeDay('2099-01-01', '2099-01-01'), 'Hoje');
  assert.equal(relativeDay('2099-01-02', '2099-01-01'), 'Amanhã');
  assert.equal(relativeDay('2098-12-31', '2099-01-01'), 'Ontem');
  assert.equal(relativeDay('2099-01-06', '2099-01-01'), 'Em 5 dias');
  assert.equal(relativeDay('2098-12-30', '2099-01-01'), 'Há 2 dias');
  // "Hoje" do aparelho: 23h em São Paulo (UTC-3) ainda é o mesmo dia local.
  const late = new Date('2099-01-02T02:00:00Z');
  late.getTimezoneOffset = () => 180;
  assert.equal(localToday(late), '2099-01-01');
});

test('endereço em duas linhas e link de mapa sem API', () => {
  const address = { rua: 'Rua das Flores', numero: '100', complemento: 'Bloco B', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG', cep: '38400000' };
  assert.deepEqual(addressLines(address), ['Rua das Flores, 100 – Bloco B', 'Centro, Uberlândia – MG, 38400-000']);
  assert.deepEqual(addressLines({ ...address, complemento: null, bairro: null, cep: null }), ['Rua das Flores, 100', 'Uberlândia – MG']);
  const url = new URL(mapsUrl('Hotel & Spa', address));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/search/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('query'), 'Hotel & Spa, Rua das Flores, 100 – Bloco B, Centro, Uberlândia – MG, 38400-000');
  assert.equal(new URL(mapsUrl('Hotel', null, { bairro: null, cidade: 'Uberaba', uf: 'MG' })).searchParams.get('query'), 'Hotel, Uberaba - MG');
  assert.equal(mapsUrl('Hotel', null, null), null);
});

test('arquivo .ics com horário local, escape de texto e linhas dobradas', () => {
  const ics = calendarFile({ uid: 'reserva-1@hospedja', title: 'Hospedagem: Hotel, Spa; e \\ mais', start: '2099-01-15', end: '2099-01-20',
    startTime: '14:00:00', endTime: '12:00:00', location: 'Rua X, 100\nCentro', description: 'Á'.repeat(80) }, new Date('2099-01-01T10:20:30.456Z'));
  const lines = ics.split('\r\n');
  assert.ok(ics.endsWith('\r\n'));
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.ok(lines.includes('DTSTART:20990115T140000'));
  assert.ok(lines.includes('DTEND:20990120T120000'));
  assert.ok(lines.includes('DTSTAMP:20990101T102030Z'));
  assert.ok(lines.includes('SUMMARY:Hospedagem: Hotel\\, Spa\\; e \\\\ mais'));
  assert.ok(lines.includes('LOCATION:Rua X\\, 100\\nCentro'));
  const encoder = new TextEncoder();
  for (const line of lines) assert.ok(encoder.encode(line).length <= 75, `linha longa: ${line}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes(`DESCRIPTION:${'Á'.repeat(80)}`));
});

test('.ics de dia inteiro quando não há horário (ou horário inválido)', () => {
  const ics = calendarFile({ uid: 'p@h', title: 'Passeio', start: '2099-03-10', end: '2099-03-10', startTime: null, endTime: null });
  assert.match(ics, /DTSTART;VALUE=DATE:20990310\r\nDTEND;VALUE=DATE:20990311/);
  assert.doesNotMatch(ics, /LOCATION|DESCRIPTION/);
  const sameDayInverted = calendarFile({ uid: 'p@h', title: 'P', start: '2099-03-10', end: '2099-03-10', startTime: '12:00', endTime: '09:00' });
  assert.match(sameDayInverted, /VALUE=DATE:20990310/);
  const stay = calendarFile({ uid: 'r@h', title: 'R', start: '2099-03-10', end: '2099-03-12' });
  assert.match(stay, /DTEND;VALUE=DATE:20990312/);
  assert.match(calendarFile({ uid: 'p@h', title: 'P', start: '2099-03-10', end: '2099-03-10', startTime: '09:00', endTime: '12:00' }), /DTEND:20990310T120000/);
});

test('linha do tempo da estadia conforme situação e datas', () => {
  const base = { checkin: '2099-01-10', checkout: '2099-01-12', solicitadaEm: '2099-01-01 10:00:00', pagoEm: '2099-01-02 09:00:00' };
  const states = (status, today) => stayTimeline({ ...base, status }, today).map(s => s.state);
  assert.deepEqual(states('PENDENTE', '2099-01-05'), ['done', 'current', 'upcoming', 'upcoming']);
  assert.deepEqual(states('CONFIRMADA', '2099-01-05'), ['done', 'done', 'current', 'upcoming']);
  assert.deepEqual(states('CONFIRMADA', '2099-01-11'), ['done', 'done', 'current', 'upcoming']);
  assert.deepEqual(states('CONFIRMADA', '2099-01-12'), ['done', 'done', 'current', 'upcoming']);
  assert.deepEqual(states('CONCLUIDA', '2099-01-05'), ['done', 'done', 'upcoming', 'done']);
  assert.deepEqual(states('CANCELADA', '2099-01-05'), ['done', 'cancelled', 'cancelled', 'cancelled']);
  assert.deepEqual(states('NAO_COMPARECEU', '2099-01-13'), ['done', 'done', 'cancelled', 'cancelled']);
  const steps = stayTimeline({ ...base, status: 'CONFIRMADA' }, '2099-01-05');
  assert.equal(steps[0].detail, '01/01/2099');
  assert.equal(steps[1].detail, '02/01/2099');
  assert.equal(steps[2].detail, 'Previsto para 10/01/2099');
  assert.equal(stayTimeline({ ...base, pagoEm: null, solicitadaEm: null, status: 'CONFIRMADA' }, '2099-01-05')[1].detail, 'Confirmada');
});

test('linha do tempo do passeio', () => {
  const states = (situacao, today = '2099-01-05') => tourTimeline(situacao, '2099-01-10', today).map(s => s.state);
  assert.deepEqual(states('AGUARDANDO_ACEITE'), ['done', 'current', 'upcoming', 'upcoming']);
  assert.deepEqual(states('AGUARDANDO_PAGAMENTO'), ['done', 'done', 'current', 'upcoming']);
  assert.deepEqual(states('PAGA'), ['done', 'done', 'done', 'current']);
  assert.deepEqual(states('PAGA', '2099-01-11'), ['done', 'done', 'done', 'current']);
  assert.deepEqual(states('CANCELADA'), ['done', 'cancelled', 'cancelled', 'cancelled']);
  assert.equal(tourTimeline('VENCIDA', '2099-01-10', '2099-01-11')[1].detail, 'Data passou sem resposta');
  assert.equal(tourTimeline('PAGA', '2099-01-10', '2099-01-05')[3].detail, '10/01/2099');
});

test('agenda do guia: hoje, aguardando, próximos e encerrados', () => {
  const b = (id, data_servico, situacao) => ({ id, data_servico, situacao });
  const items = [b(1, '2099-01-05', 'PAGA'), b(2, '2099-01-09', 'AGUARDANDO_ACEITE'), b(3, '2099-01-08', 'PAGA'), b(4, '2099-01-07', 'AGUARDANDO_PAGAMENTO'),
    b(5, '2099-01-03', 'PAGA'), b(6, '2099-01-09', 'CANCELADA'), b(7, '2099-01-05', 'VENCIDA'), b(8, '2099-01-01', 'VENCIDA')];
  const agenda = guideAgenda(items, '2099-01-05');
  assert.deepEqual(agenda.hoje.map(i => i.id), [1]);
  assert.deepEqual(agenda.aguardando.map(i => i.id), [2]);
  assert.deepEqual(agenda.proximos.map(i => i.id), [4, 3]);
  assert.deepEqual(agenda.encerrados.map(i => i.id), [6, 7, 5, 8]);
});

test('agenda do hotel: só pagas, chegadas/saídas de hoje e próximas 14 dias', () => {
  const r = (id, checkin, checkout, status_codigo = 'CONFIRMADA') => ({ id, checkin, checkout, status_codigo });
  const items = [r(1, '2099-01-05', '2099-01-07'), r(2, '2099-01-03', '2099-01-05'), r(3, '2099-01-04', '2099-01-08', 'CONCLUIDA'),
    r(4, '2099-01-19', '2099-01-20'), r(5, '2099-01-10', '2099-01-12'), r(6, '2099-01-20', '2099-01-21'), r(7, '2099-01-05', '2099-01-06', 'PENDENTE'),
    r(8, '2099-01-06', '2099-01-07', 'CANCELADA')];
  const agenda = hotelAgenda(items, '2099-01-05');
  assert.deepEqual(agenda.chegadasHoje.map(i => i.id), [1]);
  assert.deepEqual(agenda.saidasHoje.map(i => i.id), [2]);
  assert.deepEqual(agenda.hospedados.map(i => i.id), [3]);
  assert.deepEqual(agenda.proximas.map(i => i.id), [5, 4]);
});
