import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Logo from '../components/Logo';
import Icon from '../components/Icon';
import { Empty, ErrorNotice, Page } from '../components/Page';
import { PublishedPhotos } from '../components/PhotoManager';
import { useCatalog } from '../context/CatalogContext';
import { useAuth } from '../context/AuthContext';
import { amenitiesOf, money } from '../lib/format';
import type { HotelRecord, RoomRecord } from '../api/types';

export function CatalogStatus() {
  const { loading, error, retry } = useCatalog();
  if (loading) return <p role="status" className="notice">Carregando o catálogo...</p>;
  return error ? <ErrorNotice message={error} retry={retry} /> : <button type="button" onClick={retry} className="refresh-button"><Icon name="refresh" size={17} />Atualizar catálogo</button>;
}

function PhotoPlaceholder({ guide = false }: { guide?: boolean }) {
  return <div className="photo-placeholder"><Icon name={guide ? 'compass' : 'building'} size={56} /><span>{guide ? 'Conheça seu guia' : 'Fotos em breve'}</span></div>;
}

function HotelCard({ hotel }: { hotel: HotelRecord }) {
  const { rooms, favorites, pendingFavorites, toggleFavorite } = useCatalog();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const prices = rooms.filter(room => String(room.id_hotel) === String(hotel.id_hotel)).map(room => Number(room.valor_diaria)).filter(Number.isFinite);
  const id = String(hotel.id_hotel);
  const liked = favorites.includes(id);
  const saving = pendingFavorites.includes(id);
  const onFavorite = () => user ? toggleFavorite(id) : navigate('/login', { state: { from: pathname } });
  return <article className="hotel-card">
    <div className="hotel-card-media">
      <Link to={`/app/hotel/${hotel.id_hotel}`} aria-label={`Conhecer ${hotel.nome}`}>
        <PublishedPhotos resource="hoteis" id={hotel.id_hotel} title={hotel.nome} version={hotel.versao} cover fallback={<PhotoPlaceholder />} />
      </Link>
      <button type="button" aria-label={`${liked ? 'Remover dos' : 'Adicionar aos'} favoritos: ${hotel.nome}`} aria-pressed={liked} aria-busy={saving} disabled={saving} title={user ? undefined : 'Entre na sua conta para salvar favoritos'} onClick={onFavorite} className="favorite-button">
        <Icon name="heart" size={21} filled={liked} />
      </button>
    </div>
    <Link to={`/app/hotel/${hotel.id_hotel}`} className="hotel-card-body">
      <p className="eyebrow">{hotel.categoria?.replaceAll('_', ' ') || 'Hospedagem'}</p>
      <h3>{hotel.nome}</h3>
      <p className="hotel-description">{hotel.descricao || 'Conheça esta hospedagem.'}</p>
      <p className="hotel-price">{prices.length ? <>A partir de <strong>{money(Math.min(...prices))}</strong><span> / diária</span></> : 'Consulte os quartos'}</p>
    </Link>
  </article>;
}

export function CatalogScreen({ favoritesOnly = false, explore = false }: { favoritesOnly?: boolean; explore?: boolean }) {
  const { hotels, loading, error, favorites, favoritesLoading, favoriteError } = useCatalog();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('TODOS');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const matches = hotels.filter(hotel => (!favoritesOnly || favorites.includes(String(hotel.id_hotel))) && (category === 'TODOS' || hotel.categoria === category) && normalize(`${hotel.nome} ${hotel.descricao ?? ''}`).includes(normalize(query)));
  const title = favoritesOnly ? 'Seus lugares favoritos' : explore ? 'Descubra sua próxima viagem' : 'Para onde vamos hoje?';

  return <section className="catalog">
    <div className="mobile-brand"><Logo size={34} /><Link to={user ? '/app/profile' : '/login'} className="secondary-button">{user ? 'Meu perfil' : 'Entrar'}</Link></div>
    <header className="catalog-hero"><div className="catalog-hero-inner">
      <p className="eyebrow">{favoritesOnly ? 'Suas próximas descobertas' : 'Hospedagens & experiências'}</p>
      <h1>{title}</h1>
      <p className="catalog-hero-copy">{user ? `Olá, ${user.nome.split(' ')[0]}! ` : ''}{favoritesOnly ? 'Reúna os lugares que fazem parte dos seus planos.' : 'Encontre um lugar para ficar e descubra o que torna cada viagem especial.'}</p>
      <span className="hero-compass" aria-hidden="true"><Icon name="compass" size={80} /></span>
      <label className="sr-only" htmlFor="hotel-search">Buscar hospedagem</label>
      <div className="catalog-search"><Icon name="search" size={22} /><input id="hotel-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome ou descrição do hotel..." /></div>
    </div></header>
    <div className="catalog-content">
      <div className="category-filters" role="group" aria-label="Categorias">
        {[['TODOS', 'Todos'], ['HOTEL', 'Hotéis'], ['POUSADA', 'Pousadas'], ['RESORT', 'Resorts'], ['HOSTEL', 'Hostels']].map(([value, label]) => <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)} className="category-chip">{label}</button>)}
      </div>
      {favoritesOnly && <p className="text-sm text-gray-500">{favoritesLoading ? 'Carregando seus favoritos…' : 'Seus favoritos ficam salvos na sua conta, no site e no app.'}</p>}
      {favoriteError && <p role="alert" className="error-notice">{favoriteError}</p>}
      <div className="results-heading"><div><h2 className="section-title">{favoritesOnly ? 'Hospedagens salvas' : 'Encontre seu lugar'}</h2>{!loading && !error && <p aria-live="polite">{matches.length} {matches.length === 1 ? 'opção para conhecer' : 'opções para conhecer'}</p>}</div><CatalogStatus /></div>
      {!loading && !error && (matches.length ? <div className={`hotel-grid ${matches.length === 1 ? 'single' : matches.length === 2 ? 'two' : ''}`}>{matches.map(hotel => <HotelCard key={hotel.id_hotel} hotel={hotel} />)}</div> : <Empty>
        <p>{hotels.length ? 'Nenhuma hospedagem encontrada com esses filtros.' : 'Ainda não há hospedagens cadastradas disponíveis. Volte em breve.'}</p>
        {(query || category !== 'TODOS') && <button type="button" className="secondary-button mt-5" onClick={() => { setQuery(''); setCategory('TODOS'); }}>Limpar filtros</button>}
        {favoritesOnly && <Link to="/app/home" className="secondary-button mt-5">Explorar hospedagens</Link>}
      </Empty>)}
      <aside className="guide-promo"><div className="guide-promo-copy"><span className="guide-promo-icon"><Icon name="compass" size={27} /></span><div><h2 className="font-display font-semibold">Conheça quem conhece o destino</h2><p>Descubra a região pelo olhar de quem vive nela.</p></div></div><Link to="/app/guides" className="secondary-button">Explorar guias locais</Link></aside>
    </div>
  </section>;
}

function RoomCard({ room, hotelId, detail = false }: { room: RoomRecord; hotelId: string; detail?: boolean }) {
  return <article className="card room-card">
    <PublishedPhotos resource="quartos" id={room.id_tipo_quarto} title={room.nome} version={room.versao} cover={!detail} fallback={<PhotoPlaceholder />} />
    <div><span className="status-badge">{room.tipo}</span><h2 className="font-display font-semibold text-lg mt-3">{room.nome}</h2></div>
    <p className="room-meta">Até {room.capacidade} hóspedes{room.tamanho_m2 ? ` · ${room.tamanho_m2} m²` : ''}{room.quantidade_camas ? ` · ${room.quantidade_camas} cama(s)` : ''}</p>
    {detail && <p className="detail-prose">{room.descricao || 'Descrição não informada.'}</p>}
    <p className="room-price">{money(room.valor_diaria)}<span>/ diária de referência</span></p>
    {detail ? <><Link className="primary-button" to={`/app/booking?quarto=${encodeURIComponent(room.id_tipo_quarto)}`}>Reservar este quarto</Link><p className="text-sm text-gray-500">O total é calculado na reserva. Ainda não há consulta de disponibilidade por data.</p></> : <Link className="secondary-button" to={`/app/hotel/${hotelId}/room/${room.id_tipo_quarto}`}>Ver detalhes</Link>}
  </article>;
}

export function HotelDetailScreen({ roomsOnly = false, roomOnly = false }: { roomsOnly?: boolean; roomOnly?: boolean }) {
  const { id, roomId } = useParams();
  const { hotels, rooms, loading, error } = useCatalog();
  const hotel = hotels.find(item => String(item.id_hotel) === id);
  const matches = rooms.filter(room => String(room.id_hotel) === id && (!roomOnly || String(room.id_tipo_quarto) === roomId));
  return <Page wide={!roomOnly} title={roomOnly ? 'Detalhes do quarto' : roomsOnly ? 'Conheça os quartos' : 'Sua próxima hospedagem'} back={roomsOnly || roomOnly ? `/app/hotel/${id}` : '/app/home'}>
    <div className="flex justify-end"><CatalogStatus /></div>
    {!loading && !error && (!hotel ? <Empty>Hospedagem não encontrada ou indisponível.</Empty> : <>
      {!roomsOnly && !roomOnly && <>
        <div className="detail-intro"><p className="eyebrow">{hotel.categoria?.replaceAll('_', ' ')}</p><h2>{hotel.nome}</h2>
          {!!hotel.classificacao && <p className="text-sm text-gray-600"><span className="text-orange-600" aria-hidden="true">{ '★'.repeat(hotel.classificacao)}</span> · Classificação informada: {hotel.classificacao} estrelas</p>}
        </div>
        <PublishedPhotos resource="hoteis" id={hotel.id_hotel} title={hotel.nome} version={hotel.versao} fallback={<PhotoPlaceholder />} />
        <div className="detail-info"><div className="card"><h3 className="font-semibold text-lg mb-4">Sobre a hospedagem</h3><p className="detail-prose whitespace-pre-line">{hotel.descricao || 'Descrição não informada.'}</p></div>
          {amenitiesOf(hotel.comodidades).length > 0 && <div className="card"><h3 className="font-semibold text-lg mb-4">Comodidades</h3><ul className="amenities">{amenitiesOf(hotel.comodidades).map((amenity, index) => <li key={index}><Icon name="check" size={18} className="text-violet-700" />{amenity}</li>)}</ul></div>}
        </div>
        <div><h3 className="section-title">Quartos cadastrados</h3><p className="text-sm text-gray-500 mt-2">Encontre o espaço que combina com a sua viagem.</p></div>
      </>}
      {matches.length ? <div className={roomOnly ? 'room-detail' : 'room-grid'}>{matches.map(room => <RoomCard key={room.id_tipo_quarto} room={room} hotelId={id!} detail={roomOnly} />)}</div> : <Empty>Nenhum quarto disponível para consulta.</Empty>}
      <p className="text-xs text-gray-500">Os valores são diárias de referência do catálogo. O total é calculado ao criar a reserva. Ainda não há bloqueio de vagas por período.</p>
    </>)}
  </Page>;
}

export function GuidesCatalogScreen() {
  const { guides, loading, error } = useCatalog();
  const [query, setQuery] = useState('');
  const matches = guides.filter(guide => `${guide.nome} ${guide.especialidade ?? ''} ${guide.area_atuacao ?? ''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  return <Page title="Guias locais" wide>
    <div><p className="eyebrow">Um novo olhar sobre a viagem</p><p className="detail-prose mt-2">Conheça os profissionais e suas especialidades.</p></div>
    <div className="catalog-search !mt-0"><Icon name="search" size={22} /><input aria-label="Buscar guia" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome, especialidade ou região..." /></div>
    <div className="results-heading"><p>{!loading && !error && `${matches.length} ${matches.length === 1 ? 'profissional' : 'profissionais'}`}</p><CatalogStatus /></div>
    {!loading && !error && (matches.length ? <div className="guide-grid">{matches.map(guide => <Link key={guide.id_guia} className="card guide-card" to={`/app/guide/${guide.id_guia}`}>
      <PublishedPhotos resource="guias" id={guide.id_guia} title={guide.nome} version={guide.versao} cover fallback={<PhotoPlaceholder guide />} />
      <h2 className="font-display font-semibold text-lg mt-2">{guide.nome}</h2><p className="text-violet-700 text-sm">{guide.especialidade || 'Guia de turismo'}</p>
      <p className="text-gray-500 text-sm flex gap-2 items-center"><Icon name="pin" size={16} />{guide.area_atuacao || 'Área de atuação não informada'}</p>
      <p className="font-semibold mt-2">{guide.valor_diaria == null ? 'Valor sob consulta' : `${money(guide.valor_diaria)} / diária de referência`}</p>
    </Link>)}</div> : <Empty><p>Nenhum guia encontrado. Novos profissionais aparecerão aqui quando estiverem disponíveis.</p>{query && <button type="button" className="secondary-button mt-5" onClick={() => setQuery('')}>Limpar busca</button>}<Link className="secondary-button mt-5" to="/app/home">Explorar hospedagens</Link></Empty>)}
  </Page>;
}

export function GuideDetailScreen() {
  const { id } = useParams();
  const { guides, loading, error } = useCatalog();
  const guide = guides.find(item => String(item.id_guia) === id);
  return <Page title="Conheça seu guia" back="/app/guides">
    <div className="flex justify-end"><CatalogStatus /></div>
    {!loading && !error && (guide ? <>
      <div className="detail-intro"><p className="eyebrow">{guide.especialidade || 'Guia local'}</p><h2>{guide.nome}</h2><p className="text-gray-600 flex items-center gap-2"><Icon name="pin" size={18} />{guide.area_atuacao}</p></div>
      <PublishedPhotos resource="guias" id={guide.id_guia} title={guide.nome} version={guide.versao} fallback={<PhotoPlaceholder guide />} />
      <div className="card"><h3 className="font-semibold text-lg mb-4">Conheça o profissional</h3><p className="detail-prose whitespace-pre-line">{guide.descricao || 'Apresentação não informada.'}</p>
        {guide.servicos_oferecidos && <><h3 className="font-semibold text-lg mt-6 mb-3">Serviços oferecidos</h3><p className="detail-prose whitespace-pre-line">{guide.servicos_oferecidos}</p></>}
      </div><p className="notice">A contratação de guias ainda não está disponível nesta etapa.</p>
    </> : <Empty>Guia não encontrado ou indisponível.</Empty>)}
  </Page>;
}
