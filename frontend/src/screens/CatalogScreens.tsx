import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { messageOf } from '../api/client';
import SearchBar from '../components/SearchBar';
import { bookingQuery, cityParams, guestsLabel, parseSearch, periodLabel, searchError, searchToParams } from '../lib/search';
import CityGrid from '../components/CityGrid';
import Logo from '../components/Logo';
import Icon from '../components/Icon';
import { Empty, ErrorNotice, Page } from '../components/Page';
import { PublishedPhotos } from '../components/PhotoManager';
import TourRequestForm from '../components/TourRequestForm';
import { useCatalog } from '../context/CatalogContext';
import { useAuth } from '../context/AuthContext';
import { amenitiesOf, lowestRate, money, placeOf, roomFacts } from '../lib/format';
import type { HotelRecord, RoomRecord } from '../api/types';

/** Situação do catálogo: carga inicial, erro com nova tentativa ou atualização discreta (a lista já carregada continua na tela). */
export function CatalogStatus({ quiet = false }: { quiet?: boolean }) {
  const { loading, error, retry, ready, refreshing } = useCatalog();
  if (loading && !ready) return <p role="status" className="catalog-loading">Carregando o catálogo...</p>;
  // Telas de detalhe: sem botão de atualizar; só avisam falha (a lista é revalidada ao navegar e ao voltar à aba).
  if (quiet && !error) return null;
  return <div className="catalog-status">
    {error && <ErrorNotice message={ready ? `Não foi possível atualizar agora: ${error}. Mostrando a última versão carregada.` : error} retry={retry} />}
    {!error && <button type="button" onClick={retry} className="refresh-button" aria-busy={refreshing} disabled={refreshing}>
      <Icon name="refresh" size={16} className={refreshing ? 'is-spinning' : undefined} />Atualizar catálogo
    </button>}
    <span role="status" className="sr-only">{refreshing ? 'Atualizando o catálogo' : ''}</span>
  </div>;
}

function PhotoPlaceholder({ guide = false }: { guide?: boolean }) {
  return <div className="photo-placeholder"><Icon name={guide ? 'compass' : 'building'} size={48} /><span>{guide ? 'Foto do guia ainda não publicada' : 'Fotos ainda não publicadas'}</span></div>;
}

const categoryLabel = (value?: string | null) => ({ APART_HOTEL: 'Apart-hotel', HOTEL: 'Hotel', POUSADA: 'Pousada', RESORT: 'Resort', HOSTEL: 'Hostel', OUTRO: 'Hospedagem' } as Record<string, string>)[value || ''] || 'Hospedagem';

function HotelCard({ hotel }: { hotel: HotelRecord }) {
  const { rooms, favorites, pendingFavorites, toggleFavorite } = useCatalog();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const bookingParams = searchToParams(parseSearch(new URLSearchParams(search))).toString();
  const hotelUrl = `/app/hotel/${hotel.id_hotel}${bookingParams ? `?${bookingParams}` : ""}`;
  const rate = hotel.oferta ? Number(hotel.oferta.valor_diaria) * hotel.oferta.quartos : lowestRate(rooms, hotel.id_hotel);
  const id = String(hotel.id_hotel);
  const liked = favorites.includes(id);
  const saving = pendingFavorites.includes(id);
  const place = placeOf(hotel.localizacao);
  const onFavorite = () => user ? toggleFavorite(id) : navigate('/login', { state: { from: pathname+search } });
  return <article className="hotel-card">
    <div className="hotel-card-media">
      <Link to={hotelUrl} aria-label={`Conhecer ${hotel.nome}`} tabIndex={-1}>
        <PublishedPhotos resource="hoteis" id={hotel.id_hotel} title={hotel.nome} version={hotel.versao} cover fallback={<PhotoPlaceholder />} />
      </Link>
      <button type="button" aria-label={`${liked ? 'Remover dos' : 'Adicionar aos'} favoritos: ${hotel.nome}`} aria-pressed={liked} aria-busy={saving} disabled={saving} title={user ? undefined : 'Entre na sua conta para salvar favoritos'} onClick={onFavorite} className="favorite-button">
        <Icon name="heart" size={20} filled={liked} />
      </button>
    </div>
    <Link to={hotelUrl} className="hotel-card-body">
      <p className="eyebrow">{categoryLabel(hotel.categoria).toLocaleUpperCase('pt-BR')}</p>
      <h3>{hotel.nome}</h3>
      {place && <p className="hotel-place"><Icon name="pin" size={15} />{place}</p>}
      <p className="hotel-price">{rate != null ? <>A partir de <strong>{money(rate)}</strong><span> / {hotel.oferta ? "noite" : "diária"}</span></> : 'Consulte os quartos'}</p>
      {hotel.oferta?.total != null && <p className="search-offer-total">{money(hotel.oferta.total)} no total ({hotel.oferta.noites} {hotel.oferta.noites === 1 ? 'noite' : 'noites'})</p>}
      {hotel.oferta && hotel.oferta.quartos > 1 && <p>{hotel.oferta.quartos} quartos</p>}
      <p className="hotel-description">{hotel.descricao || 'Conheça esta hospedagem.'}</p>
    </Link>
  </article>;
}

const CATEGORIES: [string, string][] = [['TODOS', 'Todos'], ['HOTEL', 'Hotéis'], ['POUSADA', 'Pousadas'], ['RESORT', 'Resorts'], ['HOSTEL', 'Hostels']];

export function CatalogScreen({ favoritesOnly = false }: { favoritesOnly?: boolean }) {
  const { hotels, guides, loading, error, ready, favorites, favoritesLoading, favoriteError,retry:retryCatalog } = useCatalog();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('TODOS');
  const { search } = useLocation();
  const navigate = useNavigate();
  const criteria = parseSearch(new URLSearchParams(search));
  const browsingCities=!favoritesOnly&&!criteria.cidade;
  const searching = !favoritesOnly && Object.keys(criteria).length > 0;
  const [resultPage,setResultPage]=useState<{query:string;items:HotelRecord[]}>({query:'',items:[]});
  const results=resultPage.query===search?resultPage.items:[];
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFailure, setSearchFailure] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(()=>{setCategory('TODOS');setQuery('');},[criteria.cidade,criteria.uf,criteria.bairro]);
  useEffect(() => {
    setSearchFailure(''); setSearchLoading(false);
    if (!searching||browsingCities) return;
    const invalid = searchError(criteria);
    if (invalid) { setSearchFailure(invalid); return; }
    const controller = new AbortController(); setSearchLoading(true);
    api.searchHotels(criteria, controller.signal).then(rows => { if (!controller.signal.aborted) setResultPage({query:search,items:rows}); })
      .catch(e => { if (!controller.signal.aborted) setSearchFailure(messageOf(e)); })
      .finally(() => { if (!controller.signal.aborted) setSearchLoading(false); });
    return () => controller.abort();
  }, [search, searching, revision]);
  const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const matches = (searching ? results : hotels).filter(hotel => (!favoritesOnly || favorites.includes(String(hotel.id_hotel))) && (category === 'TODOS' || hotel.categoria === category) && normalize(`${hotel.nome} ${hotel.descricao ?? ''} ${placeOf(hotel.localizacao)}`).includes(normalize(query)));
  const title = favoritesOnly ? 'Seus favoritos' : browsingCities?'Escolha seu destino':`Hospedagens em ${criteria.cidade}${criteria.uf?`, ${criteria.uf}`:''}`;
  const showList = searching ? results.length>0||!searchLoading && !searchFailure : ready || (!loading && !error);

  return <section className="catalog">
    <div className="mobile-brand"><Logo size={30} /><Link to={user ? '/app/profile' : '/login'} className="secondary-button compact">{user ? 'Meu perfil' : 'Entrar'}</Link></div>
    <header className="catalog-hero"><div className="catalog-hero-inner">
      <h1>{title}</h1>
      <p className="catalog-hero-copy">{user ? `Olá, ${user.nome.split(' ')[0]}! ` : ''}{favoritesOnly ? 'As hospedagens que você salvou, no site e no app.' : browsingCities?'Uma cidade, muitas descobertas. Encontre seu próximo lugar para ficar.':'Compare hospedagens, quartos e diárias neste destino.'}</p>
      {favoritesOnly ? <><label className="sr-only" htmlFor="hotel-search">Buscar hospedagem</label>
      <div className="catalog-search"><Icon name="search" size={20} /><input id="hotel-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, descrição ou cidade" enterKeyHint="search" /></div></> : <SearchBar criteria={criteria} />}
    </div></header>
    <div className="catalog-content">
      {browsingCities?<CityGrid criteria={criteria} onRefresh={retryCatalog}/>:<>
      {!favoritesOnly&&<div className="city-selected"><button type="button" className="secondary-button" onClick={()=>navigate(`/app/home${cityParams(criteria).size?`?${cityParams(criteria)}`:''}`)}>Trocar cidade</button><p className="text-sm text-gray-500">{criteria.checkin?`${periodLabel(criteria)} · ${guestsLabel(criteria.hospedes)}`:'Explore as diárias. Informe as datas para conferir a disponibilidade.'}</p><button type="button" className="refresh-button" disabled={searchLoading} aria-busy={searchLoading} onClick={()=>{setRevision(n=>n+1);retryCatalog();}}><Icon name="refresh" size={16}/>Atualizar catálogo</button></div>}
      <div className="category-filters" role="group" aria-label="Categorias">
        {CATEGORIES.map(([value, label]) => <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)} className="category-chip">{label}</button>)}
      </div>
      {favoritesOnly && favoritesLoading && <p role="status" className="text-sm text-gray-500">Carregando seus favoritos…</p>}
      {favoriteError && <p role="alert" className="error-notice">{favoriteError}</p>}
      <div className="results-heading"><div><h2 className="section-title">{favoritesOnly ? 'Hospedagens salvas' : searching ? criteria.checkin?`${matches.length} ${matches.length === 1 ? 'hospedagem livre' : 'hospedagens livres'} · ${periodLabel(criteria)} · ${guestsLabel(criteria.hospedes)}`:`${matches.length} ${matches.length===1?'hospedagem':'hospedagens'} neste destino` : 'Hospedagens'}</h2>{showList && <p aria-live="polite">{matches.length} {matches.length === 1 ? 'opção para conhecer' : 'opções para conhecer'}</p>}</div>{searching ? <button type="button" className="secondary-button" onClick={() => navigate('/app/home')}>Limpar busca</button> : <CatalogStatus />}</div>
      {searchLoading && <p role="status">Consultando hospedagens livres…</p>}
      {searchFailure && <ErrorNotice message={searchFailure} retry={() => setRevision(r => r + 1)} />}
      {showList && (matches.length ? <div className={`hotel-grid ${matches.length === 1 ? 'single' : matches.length === 2 ? 'two' : ''}`}>{matches.map(hotel => <HotelCard key={hotel.id_hotel} hotel={hotel} />)}</div> : <Empty>
        <p>{hotels.length ? (favoritesOnly && !favorites.length ? 'Você ainda não salvou hospedagens. Toque no coração de uma hospedagem para guardá-la aqui.' : 'Nenhuma hospedagem encontrada com esses filtros.') : 'Ainda não há hospedagens cadastradas disponíveis. Volte em breve.'}</p>
        {(query || category !== 'TODOS') && <button type="button" className="secondary-button mt-5" onClick={() => { setQuery(''); setCategory('TODOS'); }}>Limpar filtros</button>}
        {favoritesOnly && <Link to="/app/home" className="secondary-button mt-5">Ver hospedagens</Link>}
      </Empty>)}
      </>}
      {/* Guias só são sugeridos quando há guias publicados no catálogo. */}
      {!favoritesOnly && guides.length > 0 && <aside className="guide-promo"><div className="guide-promo-copy"><span className="guide-promo-icon"><Icon name="compass" size={24} /></span><div><h2 className="font-display font-semibold">Guias locais</h2><p>{guides.length === 1 ? '1 guia publicado' : `${guides.length} guias publicados`} para conhecer a região.</p></div></div><Link to="/app/guides" className="secondary-button">Ver guias</Link></aside>}
    </div>
  </section>;
}

function RoomCard({ room, hotelId, detail = false }: { room: RoomRecord; hotelId: string; detail?: boolean }) {
  const facts = roomFacts(room);
  const { search } = useLocation();
  const params = bookingQuery(parseSearch(new URLSearchParams(search)));
  const detailParams=searchToParams(parseSearch(new URLSearchParams(search))).toString();
  const suffix = detailParams ? `?${detailParams}` : '';
  const booking = `/app/booking?quarto=${encodeURIComponent(room.id_tipo_quarto)}${params ? `&${params}` : ""}`;
  return <article className={`card room-card ${detail ? 'is-detail' : ''}`}>
    <PublishedPhotos resource="quartos" id={room.id_tipo_quarto} title={room.nome} version={room.versao} cover={!detail} fallback={<PhotoPlaceholder />} />
    <div className="room-card-body">
      <div className="room-card-title">{/* No detalhe, o nome já é o título da página. */}{!detail && <h3>{room.nome}</h3>}{room.tipo && <span className="status-badge">{room.tipo}</span>}</div>
      {facts.length > 0 && <ul className="room-facts" aria-label="Características do quarto">{facts.map(fact => <li key={fact}>{fact}</li>)}</ul>}
      {detail && <p className="detail-prose">{room.descricao || 'Descrição não informada.'}</p>}
      <p className="room-price">{money(room.valor_diaria)}<span> / diária de referência</span></p>
      {detail && <><Link className="primary-button" to={booking}>Reservar este quarto</Link><p className="text-sm text-gray-500">O total é calculado na reserva. A disponibilidade nas datas é conferida ao reservar.</p></>}
    </div>
    {!detail && <div className="room-actions"><Link className="primary-button" to={booking} aria-label={`Reservar ${room.nome}`}>Reservar</Link><Link className="secondary-button" to={`/app/hotel/${hotelId}/room/${room.id_tipo_quarto}${suffix}`}>Ver detalhes</Link></div>}
  </article>;
}

const AMENITIES_PREVIEW = 6;

function AboutHotel({ hotel }: { hotel: HotelRecord }) {
  const [moreText, setMoreText] = useState(false);
  const [allAmenities, setAllAmenities] = useState(false);
  const amenities = amenitiesOf(hotel.comodidades);
  const description = hotel.descricao || 'Descrição não informada.';
  const long = description.length > 280;
  const visible = allAmenities ? amenities : amenities.slice(0, AMENITIES_PREVIEW);
  return <div className="detail-info">
    <section className="card" aria-labelledby="sobre-hospedagem"><h2 id="sobre-hospedagem" className="detail-section-title">Sobre a hospedagem</h2>
      <p id="descricao-hospedagem" className={`detail-prose whitespace-pre-line ${long && !moreText ? 'is-clamped' : ''}`}>{description}</p>
      {long && <button type="button" className="text-button" aria-expanded={moreText} aria-controls="descricao-hospedagem" onClick={() => setMoreText(!moreText)}>{moreText ? 'Mostrar menos' : 'Ler descrição completa'}</button>}
      {(hotel.checkin_inicio || hotel.checkout_fim) && <p className="text-sm text-gray-600 mt-3">{hotel.checkin_inicio && <>Check-in a partir de {hotel.checkin_inicio.slice(0, 5)}</>}{hotel.checkin_inicio && hotel.checkout_fim && ' · '}{hotel.checkout_fim && <>Checkout até {hotel.checkout_fim.slice(0, 5)}</>}</p>}
    </section>
    {amenities.length > 0 && <section className="card" aria-labelledby="comodidades"><h2 id="comodidades" className="detail-section-title">Comodidades</h2>
      <ul id="lista-comodidades" className="amenities">{visible.map((amenity, index) => <li key={index}><Icon name="check" size={17} className="text-violet-700" />{amenity}</li>)}</ul>
      {amenities.length > AMENITIES_PREVIEW && <button type="button" className="text-button mt-2" aria-expanded={allAmenities} aria-controls="lista-comodidades" onClick={() => setAllAmenities(!allAmenities)}>{allAmenities ? 'Mostrar menos' : `Ver todas as ${amenities.length} comodidades`}</button>}
    </section>}
  </div>;
}

export function HotelDetailScreen({ roomsOnly = false, roomOnly = false }: { roomsOnly?: boolean; roomOnly?: boolean }) {
  const { id, roomId } = useParams();
  const { search } = useLocation();
  const { hotels, rooms, loading, error, ready } = useCatalog();
  const hotel = hotels.find(item => String(item.id_hotel) === id);
  const matches = rooms.filter(room => String(room.id_hotel) === id && (!roomOnly || String(room.id_tipo_quarto) === roomId));
  const showContent = ready || (!loading && !error);
  const rate = hotel ? lowestRate(rooms, hotel.id_hotel) : null;
  const place = placeOf(hotel?.localizacao);
  const goToRooms = () => { const target = document.getElementById('quartos'); target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); target?.focus({ preventScroll: true }); };
  const title = roomOnly ? (matches[0]?.nome || 'Detalhes do quarto') : roomsOnly ? 'Quartos' : hotel?.nome || 'Hospedagem';
  return <Page wide={!roomOnly} title={title} back={roomsOnly || roomOnly ? `/app/hotel/${id}${search}` : `/app/home${search}`}>
    <CatalogStatus quiet />
    {showContent && (!hotel ? <Empty>Hospedagem não encontrada ou indisponível.</Empty> : <>
      {!roomsOnly && !roomOnly && <>
        <div className="detail-summary">
          <div className="detail-summary-text">
            <p className="eyebrow">{categoryLabel(hotel.categoria).toLocaleUpperCase('pt-BR')}</p>
            {place && <p className="hotel-place"><Icon name="pin" size={16} />{place}</p>}
            {!!hotel.classificacao && <p className="text-sm text-gray-600"><span className="text-orange-600" aria-hidden="true">{'★'.repeat(hotel.classificacao)}</span> {hotel.classificacao} {hotel.classificacao === 1 ? 'estrela' : 'estrelas'} · classificação informada pela hospedagem</p>}
          </div>
          <div className="detail-cta">
            <p className="detail-rate">{rate != null ? <><span>A partir de</span><strong>{money(rate)}</strong><span>/ diária</span></> : <span>Diárias nos quartos</span>}</p>
            {matches.length > 0 && <button type="button" className="primary-button" onClick={goToRooms}>Ver quartos <span className="detail-cta-count">({matches.length})</span></button>}
          </div>
        </div>
        <PublishedPhotos resource="hoteis" id={hotel.id_hotel} title={hotel.nome} version={hotel.versao} fallback={<PhotoPlaceholder />} />
        <AboutHotel hotel={hotel} />
        <div id="quartos" tabIndex={-1} className="rooms-anchor"><h2 className="section-title">Quartos</h2><p className="text-sm text-gray-500 mt-1">{matches.length === 1 ? '1 opção' : `${matches.length} opções`} · diárias de referência, a disponibilidade nas datas é conferida ao reservar.</p></div>
      </>}
      {matches.length ? <div className={roomOnly ? 'room-detail' : 'room-grid'}>{matches.map(room => <RoomCard key={room.id_tipo_quarto} room={room} hotelId={id!} detail={roomOnly} />)}</div> : <Empty>Nenhum quarto disponível para consulta.</Empty>}
      <p className="text-xs text-gray-500">Os valores são diárias de referência do catálogo. O total é calculado pelo servidor ao criar a reserva. A disponibilidade nas datas é conferida ao reservar.</p>
    </>)}
  </Page>;
}

export function GuidesCatalogScreen() {
  const { guides, loading, error, ready } = useCatalog();
  const [query, setQuery] = useState('');
  // Atalho da reserva de hotel (?de=&ate=): as datas da estadia seguem para a página do guia.
  const { search } = useLocation();
  const matches = guides.filter(guide => `${guide.nome} ${guide.especialidade ?? ''} ${guide.area_atuacao ?? ''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  const showList = ready || (!loading && !error);
  return <Page title="Guias locais" wide>
    {search.includes('de=') && <p className="notice">Escolha um guia para um passeio durante a sua estadia. O passeio é uma reserva separada da hospedagem.</p>}
    {(guides.length > 0 || query) && <div className="catalog-search !mt-0"><Icon name="search" size={20} /><input aria-label="Buscar guia" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, especialidade ou região" /></div>}
    <div className="results-heading"><p>{showList && `${matches.length} ${matches.length === 1 ? 'profissional' : 'profissionais'}`}</p><CatalogStatus /></div>
    {showList && (matches.length ? <div className="guide-grid">{matches.map(guide => <Link key={guide.id_guia} className="card guide-card" to={`/app/guide/${guide.id_guia}${search}`}>
      <PublishedPhotos resource="guias" id={guide.id_guia} title={guide.nome} version={guide.versao} cover fallback={<PhotoPlaceholder guide />} />
      <h2 className="font-display font-semibold text-lg mt-2">{guide.nome}</h2><p className="text-violet-700 text-sm">{guide.especialidade || 'Guia de turismo'}</p>
      <p className="text-gray-500 text-sm flex gap-2 items-center"><Icon name="pin" size={16} />{guide.area_atuacao || 'Área de atuação não informada'}</p>
      <p className="font-semibold mt-2">{guide.valor_diaria == null ? 'Valor sob consulta' : `${money(guide.valor_diaria)} / diária de referência`}</p>
    </Link>)}</div> : <Empty><p>{query ? 'Nenhum guia encontrado com essa busca.' : 'Nenhum guia encontrado. Ainda não há guias publicados; novos profissionais aparecerão aqui depois da aprovação.'}</p>{query && <button type="button" className="secondary-button mt-5" onClick={() => setQuery('')}>Limpar busca</button>}<Link className="secondary-button mt-5" to="/app/home">Ver hospedagens</Link></Empty>)}
  </Page>;
}

export function GuideDetailScreen() {
  const { id } = useParams();
  const { guides, loading, error, ready } = useCatalog();
  const guide = guides.find(item => String(item.id_guia) === id);
  const showContent = ready || (!loading && !error);
  return <Page title={guide?.nome || 'Guia local'} back="/app/guides">
    <CatalogStatus quiet />
    {showContent && (guide ? <>
      <div className="detail-intro"><p className="eyebrow">{guide.especialidade || 'Guia local'}</p><p className="text-gray-600 flex items-center gap-2"><Icon name="pin" size={18} />{guide.area_atuacao}</p></div>
      <PublishedPhotos resource="guias" id={guide.id_guia} title={guide.nome} version={guide.versao} fallback={<PhotoPlaceholder guide />} />
      <div className="card"><h2 className="detail-section-title">Conheça o profissional</h2><p className="detail-prose whitespace-pre-line">{guide.descricao || 'Apresentação não informada.'}</p>
        {guide.servicos_oferecidos && <><h3 className="detail-section-title mt-6">Serviços oferecidos</h3><p className="detail-prose whitespace-pre-line">{guide.servicos_oferecidos}</p></>}
      </div><TourRequestForm guide={guide} />
    </> : <Empty>Guia não encontrado ou indisponível.</Empty>)}
  </Page>;
}
