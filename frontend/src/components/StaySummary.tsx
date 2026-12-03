import { Link } from 'react-router-dom';
import type { ReservationRecord } from '../api/types';
import { money, plural, timeRange } from '../lib/format';
import { nightsBetween } from '../lib/payment';
import { addressLines, calendarFile, clock, dateParts, downloadCalendar, mapsUrl, type StepState } from '../lib/stay';
import Icon from './Icon';
import { PublishedPhotos } from './PhotoManager';

const day = (value: string) => value.slice(0, 10);
const paidStatus = (status: string) => ['CONFIRMADA', 'CONCLUIDA'].includes(status);

function DateBlock({ label, date, time, align = 'start' }: { label: string; date: string; time: string; align?: 'start' | 'end' }) {
  const parts = dateParts(date);
  return <div className={`stay-date ${align === 'end' ? 'is-end' : ''}`}>
    <span className="stay-date-label">{label}</span>
    <span className="stay-date-weekday">{parts.weekday}</span>
    <strong className="stay-date-day">{parts.day}</strong>
    {time && <span className="stay-date-time">{time}</span>}
  </div>;
}

/** Cartão da estadia: foto, hotel, quarto, datas, noites, hóspedes, valor, número e endereço. */
export function StayCard({ r, compact = false }: { r: ReservationRecord; compact?: boolean }) {
  const stay = r.hospedagem;
  const item = r.itens?.[0];
  const hotelName = stay?.nome ?? item?.hotel_nome ?? 'Hospedagem';
  const nights = nightsBetween(day(r.checkin), day(r.checkout));
  const paid = paidStatus(r.status_codigo);
  const map = stay ? mapsUrl(hotelName, stay.endereco, stay.localizacao) : null;
  const lines = stay?.endereco ? addressLines(stay.endereco) : null;
  const inTime = clock(stay?.checkin_inicio), outTime = clock(stay?.checkout_fim);
  return <article className="stay-ticket" aria-label={`Reserva #${r.id_reserva} em ${hotelName}`}>
    {!compact && stay && <div className="stay-photo"><PublishedPhotos resource="hoteis" id={stay.id_hotel} title={hotelName} cover fallback={<div className="stay-photo-fallback"><Icon name="building" size={36} /></div>} /></div>}
    <div className="stay-ticket-body">
      <div>
        <p className="stay-eyebrow">{stay?.localizacao ? [stay.localizacao.bairro, `${stay.localizacao.cidade} – ${stay.localizacao.uf}`].filter(Boolean).join(' · ') : 'Hospedagem'}</p>
        <h3 className="stay-title">{stay ? <Link to={`/app/hotel/${stay.id_hotel}`}>{hotelName}</Link> : hotelName}</h3>
        {stay && <p className="text-xs text-gray-500">Dados da hospedagem conforme cadastro atual.</p>}
        {r.itens?.map(i => <p key={i.id_tipo_quarto} className="stay-subtitle">{i.quarto_nome}{i.quantidade > 1 ? ` · ${plural(i.quantidade, 'quarto', 'quartos')}` : ''}</p>)}
      </div>
      <div className="stay-dates">
        <DateBlock label="Entrada" date={r.checkin} time={inTime ? `a partir das ${inTime}` : ''} />
        <span className="stay-nights" aria-label={plural(nights, 'noite', 'noites')}><Icon name="chevron" size={16} />{plural(nights, 'noite', 'noites')}</span>
        <DateBlock label="Saída" date={r.checkout} time={outTime ? `até ${outTime}` : ''} align="end" />
      </div>
      <dl className="stay-facts">
        <div><dt>Hóspedes</dt><dd>{plural(r.quantidade_hospedes, 'hóspede', 'hóspedes')}</dd></div>
        <div><dt>{paid ? 'Valor pago' : 'Valor'}</dt><dd>{money(r.valor_total)}</dd></div>
        <div><dt>Reserva</dt><dd>#{r.id_reserva}</dd></div>
        <div><dt>Protocolo</dt><dd className="break-all">{r.codigo_confirmacao}</dd></div>
      </dl>
    </div>
    {stay && <div className="stay-ticket-foot">
      <div className="stay-address">
        <Icon name="pin" size={20} className="shrink-0" />
        {lines ? <address className="not-italic"><strong>{lines[0]}</strong><br />{lines[1]}</address>
          : <p>{paid ? 'O hotel ainda não informou o endereço completo.' : 'O endereço completo aparece aqui depois do pagamento aprovado.'}</p>}
      </div>
      {(map || stay.contato) && <div className="stay-actions">
        {map && <a className="secondary-button compact" href={map} target="_blank" rel="noopener noreferrer">Abrir no mapa<span className="sr-only"> (abre em nova janela)</span></a>}
        {stay.contato?.telefone && <a className="secondary-button compact" href={`tel:${stay.contato.telefone.replace(/[^\d+]/g, '')}`}>Ligar para o hotel</a>}
        {stay.contato?.email && <a className="secondary-button compact" href={`mailto:${stay.contato.email}`}>E-mail do hotel</a>}
      </div>}
      {stay.contato && (stay.contato.telefone || stay.contato.email) && <p className="text-xs text-gray-500">{[stay.contato.telefone, stay.contato.email].filter(Boolean).join(' · ')}</p>}
    </div>}
  </article>;
}

/** Cartão do passeio com guia. */
export function TourSummary({ r }: { r: ReservationRecord }) {
  const tour = r.passeio!;
  const parts = dateParts(tour.data_servico);
  const contact = tour.contato_guia;
  return <article className="stay-ticket" aria-label={`Passeio #${r.id_reserva} com ${tour.guia_nome}`}>
    <div className="stay-ticket-body">
      <div>
        <p className="stay-eyebrow">Passeio com guia</p>
        <h3 className="stay-title"><Link to={`/app/guide/${tour.id_guia}`}>{tour.guia_nome}</Link></h3>
      </div>
      <div className="stay-dates is-single">
        <div className="stay-date"><span className="stay-date-label">Data</span><span className="stay-date-weekday">{parts.weekday}</span><strong className="stay-date-day">{parts.day}</strong><span className="stay-date-time">{timeRange(tour.horario_inicio, tour.horario_fim)}</span></div>
      </div>
      <dl className="stay-facts">
        <div><dt>Pessoas</dt><dd>{plural(r.quantidade_hospedes, 'pessoa', 'pessoas')}</dd></div>
        <div><dt>{r.status_codigo === 'CONFIRMADA' ? 'Valor pago' : 'Valor'}</dt><dd>{money(r.valor_total)}</dd></div>
        <div><dt>Passeio</dt><dd>#{r.id_reserva}</dd></div>
        <div><dt>Protocolo</dt><dd className="break-all">{r.codigo_confirmacao}</dd></div>
      </dl>
    </div>
    <div className="stay-ticket-foot">
      <div className="stay-address"><Icon name="message" size={20} className="shrink-0" />
        {contact ? <p><strong>Contato do guia</strong><br />{[contact.telefone, contact.email].filter(Boolean).join(' · ') || 'O guia não informou contato; fale com o SAC.'}</p>
          : <p>O contato do guia aparece aqui depois do pagamento aprovado.</p>}
      </div>
      {contact && (contact.telefone || contact.email) && <div className="stay-actions">
        {contact.telefone && <a className="secondary-button compact" href={`tel:${contact.telefone.replace(/[^\d+]/g, '')}`}>Ligar para o guia</a>}
        {contact.email && <a className="secondary-button compact" href={`mailto:${contact.email}`}>E-mail do guia</a>}
      </div>}
    </div>
  </article>;
}

/** Próximos passos depois do pagamento (hotel ou passeio). */
export function NextSteps({ r }: { r: ReservationRecord }) {
  const tour = r.passeio;
  const inTime = clock(r.hospedagem?.checkin_inicio), outTime = clock(r.hospedagem?.checkout_fim);
  const steps = tour ? [
    ['Combine o ponto de encontro', 'Use o contato do guia acima para combinar onde e a que horas vocês se encontram.'],
    ['Guarde o número do passeio', `Informe o passeio #${r.id_reserva} ao guia no dia.`],
    ['Cancelamento', 'Passeios pagos não são cancelados direto pelo app. Use “Solicitar ou acompanhar estorno”: um administrador analisa o pedido e, se autorizado, a devolução é total.']
  ] : [
    ['Apresente sua reserva no check-in', `Informe a reserva #${r.id_reserva} e o protocolo na recepção, com um documento oficial com foto.`],
    ['Horários do hotel', inTime || outTime ? [inTime && `Check-in a partir das ${inTime}`, outTime && `check-out até as ${outTime}`].filter(Boolean).join('; ') + '.' : 'Confirme os horários de entrada e saída com o hotel.'],
    ['Cancelamento', 'Reservas pagas não são canceladas direto pelo app. Use “Solicitar ou acompanhar estorno”: um administrador analisa o pedido e, se autorizado, a devolução é total.']
  ];
  return <section className="stay-steps" aria-labelledby={`proximos-${r.id_reserva}`}>
    <h3 id={`proximos-${r.id_reserva}`}>Próximos passos</h3>
    <ol>{steps.map(([title, text], index) => <li key={title}><span className="stay-step-number" aria-hidden="true">{index + 1}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol>
  </section>;
}

/** Linha do tempo vertical (estadia ou passeio). */
export function Timeline({ steps, label }: { steps: { key: string; label: string; state: StepState; detail: string }[]; label: string }) {
  const text: Record<StepState, string> = { done: 'concluído', current: 'etapa atual', upcoming: 'próxima etapa', cancelled: 'não realizado' };
  return <ol className="stay-timeline" aria-label={label}>
    {steps.map(step => <li key={step.key} className={`is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}>
      <span className="stay-timeline-dot" aria-hidden="true">{step.state === 'done' ? <Icon name="check" size={14} /> : null}</span>
      <div><strong>{step.label}</strong><span className="sr-only"> ({text[step.state]})</span>{step.detail && <p>{step.detail}</p>}</div>
    </li>)}
  </ol>;
}

/** "Adicionar ao calendário": .ics gerado no aparelho, sem serviço externo. */
export function CalendarButton({ r, className = 'secondary-button' }: { r: ReservationRecord; className?: string }) {
  function save() {
    const tour = r.passeio;
    const stay = r.hospedagem;
    const location = stay?.endereco ? [stay.nome, ...addressLines(stay.endereco)].join(', ') : stay?.localizacao ? `${stay.nome}, ${stay.localizacao.cidade} - ${stay.localizacao.uf}` : undefined;
    const content = tour
      ? calendarFile({ uid: `passeio-${r.id_reserva}@hospedja`, title: `Passeio com ${tour.guia_nome} (HospedJá)`, start: day(tour.data_servico), end: day(tour.data_servico),
        startTime: tour.horario_inicio, endTime: tour.horario_fim, description: `Passeio #${r.id_reserva} · protocolo ${r.codigo_confirmacao}. Combine o ponto de encontro com o guia.` })
      : calendarFile({ uid: `reserva-${r.id_reserva}@hospedja`, title: `Hospedagem: ${stay?.nome ?? r.itens?.[0]?.hotel_nome ?? 'HospedJá'}`, start: day(r.checkin), end: day(r.checkout),
        startTime: stay?.checkin_inicio, endTime: stay?.checkout_fim, location,
        description: `Reserva #${r.id_reserva} · protocolo ${r.codigo_confirmacao}. Apresente o número no check-in.` });
    downloadCalendar(`hospedja-${tour ? 'passeio' : 'reserva'}-${r.id_reserva}.ics`, content);
  }
  return <button type="button" className={className} onClick={save}><Icon name="calendar" size={18} /> Adicionar ao calendário</button>;
}
