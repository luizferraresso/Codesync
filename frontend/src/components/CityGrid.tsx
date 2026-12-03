import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../api';
import {messageOf} from '../api/client';
import type {CityDestination,CityPage} from '../api/types';
import {cityParams,searchError,searchToParams,type SearchCriteria} from '../lib/search';
import manifest from '../../public/images/cities/manifest.json';
import {Empty,ErrorNotice} from './Page';
import Icon from './Icon';

function CityCard({city,criteria}:{city:CityDestination;criteria:SearchCriteria}) {
  const image=manifest.images.find(item=>item.key===city.chave);
  const [broken,setBroken]=useState(false);
  const params=searchToParams({...criteria,cidade:city.cidade,uf:city.uf,bairro:undefined});
  return <article className="city-card">
    <Link className="city-card-link" to={`/app/home?${params}`} aria-label={`Ver hospedagens em ${city.cidade}, ${city.uf}`}>
      <div className="city-card-media">{image&&!broken?<img src={image.src} alt={image.alt} width={image.width} height={image.height} loading="lazy" decoding="async" onError={()=>setBroken(true)}/>:<div className="city-image-placeholder"><Icon name="pin" size={40}/><span>{city.cidade}</span></div>}</div>
      <div className="city-card-body"><span className="city-state">{city.uf}</span><h3>{city.cidade}</h3><p>{city.hoteis} {city.hoteis===1?'hospedagem':'hospedagens'}{criteria.checkin?' para sua busca':''}</p><span className="city-card-action">Conhecer hospedagens</span></div>
    </Link>
    {image&&<details className="city-photo-credit"><summary>Créditos da foto de {city.cidade}</summary><p><a href={image.sourceUrl} target="_blank" rel="noreferrer">{image.title}</a> · {image.author} · <a href={image.licenseUrl} target="_blank" rel="noreferrer">{image.license}</a>. {image.changes} Foto de {image.capturedAt?.slice(0,4)}.</p></details>}
  </article>;
}
export default function CityGrid({criteria,onRefresh}:{criteria:SearchCriteria;onRefresh:()=>void}) {
  const query=cityParams(criteria).toString(),invalid=searchError(criteria);
  const [stored,setStored]=useState<{query:string;page:CityPage}|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  const [offset,setOffset]=useState(0);
  const controller=useRef<AbortController|null>(null);
  const page=stored?.query===query?stored.page:null;
  useEffect(()=>{
    setOffset(0);
  },[query]);
  useEffect(()=>{
    controller.current?.abort();const current=new AbortController();controller.current=current;
    setLoading(true);setError('');
    if(invalid){setLoading(false);return;}
    if(offset&&stored?.query!==query)return ()=>current.abort();
    api.cities(criteria,offset,current.signal).then(next=>{
      if(current.signal.aborted)return;
      setStored(previous=>({query,page:{...next,items:offset&&previous?.query===query?[...previous.page.items,...next.items.filter(item=>!previous.page.items.some(old=>old.chave===item.chave))]:next.items}}));
    }).catch(e=>{if(!current.signal.aborted)setError(messageOf(e));}).finally(()=>{if(!current.signal.aborted)setLoading(false);});
    return ()=>current.abort();
  },[query,offset,revision,invalid]);
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible'){setOffset(0);setRevision(n=>n+1);}};
    window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
    return ()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  return <section className="city-destinations" aria-labelledby="city-destinations-title">
    <div className="results-heading"><div><p className="eyebrow">Seu próximo destino</p><h2 id="city-destinations-title" className="section-title">Cidades para conhecer</h2><p className="text-sm text-gray-500">{criteria.checkin?'Destinos com hospedagens compatíveis com suas datas e hóspedes.':'Escolha uma cidade para ver hospedagens e diárias. A disponibilidade por período será conferida ao informar as datas.'}</p></div><button type="button" className="refresh-button" disabled={loading} aria-busy={loading} onClick={()=>{setOffset(0);setRevision(n=>n+1);onRefresh();}}><Icon name="refresh" size={16}/>Atualizar destinos</button></div>
    {invalid?<ErrorNotice message={invalid}/>:<>
      {error&&<ErrorNotice message={page?`Não foi possível atualizar agora: ${error}. Mostrando os destinos já carregados.`:error} retry={()=>setRevision(n=>n+1)}/>}
      <p className="sr-only" role="status">{loading?'Carregando destinos…':page?`${page.total} cidades encontradas`:''}</p>
      {!page&&loading&&<div className="city-loading" role="status">Carregando cidades com hospedagens…</div>}
      {page&&page.items.length>0&&<div className="city-grid">{page.items.map(city=><CityCard key={city.chave} city={city} criteria={criteria}/>)}</div>}
      {page&&!page.items.length&&!loading&&!error&&<Empty><p>{criteria.checkin?'Não encontramos cidades com hospedagens para essas datas e hóspedes. Altere os filtros para explorar outros períodos.':'Ainda não há cidades com hospedagens disponíveis. Volte em breve.'}</p></Empty>}
      {page?.hasMore&&<button type="button" className="secondary-button city-load-more" disabled={loading} onClick={()=>{setOffset(page.offset+page.limit);setRevision(n=>n+1);}}>{loading?'Carregando…':'Ver mais cidades'}</button>}
    </>}
  </section>;
}
