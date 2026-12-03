import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { messageOf } from '../api/client';
import type { HotelRecord, RoomRecord, GuideRecord } from '../api/types';
import { useAuth } from './AuthContext';
import { useLocation } from 'react-router-dom';

type Catalog = {
  hotels: HotelRecord[]; rooms: RoomRecord[]; guides: GuideRecord[];
  loading: boolean; error: string; retry: () => void;
  // ready: já houve uma carga bem-sucedida; atualizações seguintes mantêm a lista na tela (refreshing).
  ready: boolean; refreshing: boolean;
  // Favoritos ficam no servidor (tb_favorito) e acompanham a conta em qualquer aparelho.
  favorites: string[]; favoritesLoading: boolean; favoriteError: string;
  pendingFavorites: string[]; toggleFavorite: (id: string) => void;
};
const Context = createContext<Catalog | null>(null);
export function CatalogProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname,search } = useLocation();
  // A entrada por cidades não precisa carregar todos os hotéis e quartos do catálogo.
  const needsInventory=/^\/app\/(hotel|favorites|booking)(\/|$)/.test(pathname)||pathname==='/app/home'&&Boolean(new URLSearchParams(search).get('cidade'));
  const [inventoryReady,setInventoryReady]=useState(false);
  const [hotels, setHotels] = useState<HotelRecord[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [guides, setGuides] = useState<GuideRecord[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (/^\/app\/(home|explore|search|favorites|guides|guide|hotel)(\/|$)/.test(pathname)) retry();
  }, [pathname, retry]);
  useEffect(() => {
    const refreshVisible = () => { if (document.visibilityState === 'visible') retry(); };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [retry]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');
  const [pendingFavorites, setPendingFavorites] = useState<string[]>([]);
  // Respostas de outra conta (logout/login durante a requisição) são descartadas.
  const owner = useRef<string | null>(null);
  const pending = useRef(new Set<string>());
  const userId = user ? String(user.id_usuario) : null;
  useEffect(() => {
    owner.current = userId;
    pending.current = new Set(); setPendingFavorites([]);
    setFavorites([]); setFavoriteError('');
    if (!userId) { setFavoritesLoading(false); return; }
    const controller = new AbortController();
    setFavoritesLoading(true);
    api.favorites(controller.signal)
      .then(items => { if (!controller.signal.aborted) setFavorites(items.map(item => String(item.id_hotel))); })
      .catch(e => { if (!controller.signal.aborted) setFavoriteError(`Não foi possível carregar seus favoritos: ${messageOf(e)}`); })
      .finally(() => { if (!controller.signal.aborted) setFavoritesLoading(false); });
    return () => controller.abort();
  }, [userId]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([needsInventory?api.hotels(controller.signal):Promise.resolve(null), needsInventory?api.rooms(controller.signal):Promise.resolve(null), api.guides(controller.signal)])
      .then(([h, r, g]) => {
        if (!controller.signal.aborted) {
          const published = (item:{estado_publicacao?:string|null})=>!item.estado_publicacao||item.estado_publicacao==='APROVADA';
          if(h&&r) {
            const active = h.filter(item => item.status === 'ATIVO'&&published(item));
            const hotelIds = new Set(active.map(item => String(item.id_hotel)));
            setHotels(active);
            setRooms(r.filter(item => item.status === 'DISPONIVEL' && published(item) && hotelIds.has(String(item.id_hotel))));
            setInventoryReady(true);
          }
          setGuides(g.filter(item => item.status === 'ATIVO' && published(item) && item.status_aprovacao === 'APROVADO'));
          setReady(true);
        }
      })
      .catch(e => { if (!controller.signal.aborted) setError(messageOf(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt, user?.id_usuario,needsInventory]);
  const favoritesRef = useRef(favorites);
  useEffect(() => { favoritesRef.current = favorites; }, [favorites]);
  const toggleFavorite = useCallback((id: string) => {
    const account = owner.current;
    if (!account || pending.current.has(id)) return;
    const next = !favoritesRef.current.includes(id);
    const apply = (favorite: boolean) => setFavorites(prev => favorite
      ? (prev.includes(id) ? prev : [id, ...prev]) : prev.filter(x => x !== id));
    pending.current.add(id); setPendingFavorites([...pending.current]);
    setFavoriteError(''); apply(next);
    api.setFavorite(id, next)
      .catch(e => {
        if (owner.current !== account) return;
        apply(!next);
        setFavoriteError(`Não foi possível ${next ? 'salvar' : 'remover'} o favorito: ${messageOf(e)}`);
      })
      .finally(() => {
        if (owner.current !== account) return;
        pending.current.delete(id); setPendingFavorites([...pending.current]);
      });
  }, []);
  const effectiveReady=ready&&(!needsInventory||inventoryReady);
  const effectiveLoading=loading||needsInventory&&!inventoryReady&&!error;
  const refreshing = effectiveLoading && effectiveReady;
  const value = useMemo(() => ({ hotels, rooms, guides, loading:effectiveLoading, error, retry, ready:effectiveReady, refreshing, favorites, favoritesLoading, favoriteError, pendingFavorites, toggleFavorite }),
    [hotels, rooms, guides, effectiveLoading, error, retry, effectiveReady, refreshing, favorites, favoritesLoading, favoriteError, pendingFavorites, toggleFavorite]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useCatalog() {
  const value = useContext(Context);
  if (!value) throw new Error('CatalogProvider ausente');
  return value;
}
