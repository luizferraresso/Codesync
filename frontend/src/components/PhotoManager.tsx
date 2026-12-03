import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {readMedia} from '../api';
import {professional,type Photo} from '../api/professional';
import {ApiError,messageOf} from '../api/client';
import {Empty,ErrorNotice} from './Page';
import {preparePhoto} from '../lib/photo-resize';
import Icon from './Icon';

type Variant='thumbnail'|'display'|'auto';
// Miniatura (até 480 px) para áreas pequenas; versão de exibição (até 1920 px) quando a área, na densidade da tela, pede mais.
function pickVariant(variant:Variant,width:number):'thumbnail'|'display'{
  if(variant!=='auto')return variant;
  const density=Math.min(window.devicePixelRatio||1,3);
  return width>0&&width*density<=520?'thumbnail':'display';
}
export function PhotoImage({photo,alt,thumbnail=false,variant,className='w-full h-48 object-cover rounded-xl'}:{photo:Photo;alt:string;thumbnail?:boolean;variant?:Variant;className?:string}) {
  const [source,setSource]=useState(''),[failed,setFailed]=useState(false),[pending,setPending]=useState(true),[chosen,setChosen]=useState<'thumbnail'|'display'|null>(null);
  const box=useRef<HTMLDivElement>(null);
  const wanted:Variant=variant||(thumbnail?'thumbnail':'display');
  useLayoutEffect(()=>{setChosen(pickVariant(wanted,box.current?.clientWidth||0));},[wanted]);
  const value=chosen?((chosen==='thumbnail'?photo.thumbnail_url:photo.url_leitura)||photo.url_leitura||photo.thumbnail_url||''):'';
  useEffect(()=>{if(!chosen)return;const controller=new AbortController();let local='';setSource('');setFailed(false);setPending(true);
    if(value)void readMedia(value,controller.signal).then(blob=>{if(!controller.signal.aborted){local=URL.createObjectURL(blob);setSource(local);}}).catch(()=>{if(!controller.signal.aborted)setFailed(true);}).finally(()=>{if(!controller.signal.aborted)setPending(false);});
    else setPending(false);
    return()=>{controller.abort();if(local)URL.revokeObjectURL(local);};
  },[value,chosen]);
  if(pending)return <div ref={box} className={`${className} bg-violet-50`} role="status" aria-label={`Carregando imagem: ${alt}`} data-photo-state="loading"/>;
  return source&&!failed?<img src={source} alt={alt} className={className} loading="lazy" decoding="async" draggable={false} data-photo-state="ready" data-variant={chosen||undefined} onError={()=>setFailed(true)}/>:<div className={`${className} bg-violet-50 flex flex-col gap-2 items-center justify-center text-sm text-gray-600`} role="img" aria-label={alt} data-photo-state="error"><Icon name="image" size={26}/><span>Imagem indisponível</span></div>;
}

// Gesto horizontal: arrastar mais de 48 px troca de foto; toques curtos continuam como clique.
function useSwipe(onPrevious:()=>void,onNext:()=>void){
  const start=useRef<{x:number;y:number}|null>(null),moved=useRef(false);
  return {
    onPointerDown:(event:React.PointerEvent)=>{if(event.pointerType!=='mouse'){start.current={x:event.clientX,y:event.clientY};moved.current=false;}},
    onPointerUp:(event:React.PointerEvent)=>{const origin=start.current;start.current=null;if(!origin)return;const dx=event.clientX-origin.x,dy=event.clientY-origin.y;
      if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5){moved.current=true;if(dx<0)onNext();else onPrevious();}},
    onPointerCancel:()=>{start.current=null;},
    onClickCapture:(event:React.MouseEvent)=>{if(moved.current){event.preventDefault();event.stopPropagation();moved.current=false;}},
  };
}

function PhotoLightbox({photos,index,title,onIndex,onClose}:{photos:Photo[];index:number;title:string;onIndex:(index:number)=>void;onClose:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const total=photos.length,photo=photos[index];
  const previous=()=>onIndex((index-1+total)%total),next=()=>onIndex((index+1)%total);
  const swipe=useSwipe(previous,next);
  useEffect(()=>{const dialog=ref.current;const trigger=document.activeElement as HTMLElement|null;dialog?.showModal();return()=>{if(dialog?.open)dialog.close();trigger?.focus?.();};},[]);
  return <dialog ref={ref} className="lightbox" aria-label={`Fotos de ${title}`} onClose={onClose} onKeyDown={event=>{if(total>1&&event.key==='ArrowLeft'){event.preventDefault();previous();}if(total>1&&event.key==='ArrowRight'){event.preventDefault();next();}}}>
    <div className="lightbox-bar"><p aria-live="polite">Foto {index+1} de {total}</p><button type="button" className="lightbox-close" onClick={()=>ref.current?.close()} aria-label="Fechar fotos"><Icon name="back" size={20}/><span>Fechar</span></button></div>
    <figure className="lightbox-stage" {...swipe}>
      <PhotoImage key={photo.id} photo={photo} alt={photo.legenda||`${title}, foto ${index+1}`} variant="display" className="lightbox-image"/>
      {photo.legenda&&<figcaption>{photo.legenda}</figcaption>}
    </figure>
    {total>1&&<div className="lightbox-nav"><button type="button" onClick={previous} aria-label="Foto anterior"><Icon name="back" size={22}/></button><button type="button" onClick={next} aria-label="Próxima foto"><Icon name="chevron" size={22}/></button></div>}
  </dialog>;
}

export function PhotoGallery({photos,title}:{photos:Photo[];title:string}) {
  const [selectedId,setSelectedId]=useState(''),[expanded,setExpanded]=useState(false);
  const sorted=[...photos].sort((a,b)=>Number(b.principal)-Number(a.principal)||a.ordem-b.ordem);
  const index=Math.max(0,sorted.findIndex(photo=>photo.id===selectedId));
  const selected=sorted[index];
  const total=sorted.length;
  const go=(next:number)=>setSelectedId(sorted[(next+total)%total]?.id||'');
  const swipe=useSwipe(()=>go(index-1),()=>go(index+1));
  if(!selected)return null;
  return <section aria-label={`Fotos de ${title}`} className="photo-gallery"><figure className="gallery-main" {...swipe}>
      <button type="button" className="gallery-open" aria-label={`Ampliar foto ${index+1} de ${total}`} onClick={()=>setExpanded(true)}><PhotoImage photo={selected} alt={selected.legenda||title} variant="auto" className="gallery-image"/></button>
      {total>1&&<><span className="gallery-counter" aria-hidden="true">{index+1}/{total}</span>
        <button type="button" className="gallery-arrow is-prev" aria-label="Foto anterior" onClick={()=>go(index-1)}><Icon name="back" size={20}/></button>
        <button type="button" className="gallery-arrow is-next" aria-label="Próxima foto" onClick={()=>go(index+1)}><Icon name="chevron" size={20}/></button></>}
      {selected.legenda&&<figcaption className="gallery-caption">{selected.legenda}</figcaption>}
    </figure>
    {total>1&&<div className="gallery-thumbnails" role="group" aria-label="Selecionar foto">{sorted.map((photo,position)=><button key={photo.id} type="button" className="gallery-thumbnail" aria-pressed={selected.id===photo.id} aria-label={`Ver foto ${position+1} de ${title}`} onClick={()=>setSelectedId(photo.id)}><PhotoImage photo={photo} alt={photo.legenda||`Foto ${position+1}`} thumbnail className="gallery-thumbnail-image"/></button>)}</div>}
    {expanded&&<PhotoLightbox photos={sorted} index={index} title={title} onIndex={position=>setSelectedId(sorted[position].id)} onClose={()=>setExpanded(false)}/>}
  </section>;
}

export function PublishedPhotos({resource,id,title,version,cover=false,fallback}:{resource:'hoteis'|'quartos'|'guias';id:string;title:string;version?:number;cover?:boolean;fallback?:ReactNode}) {
  const [photos,setPhotos]=useState<Photo[]>([]),[loading,setLoading]=useState(true);
  useEffect(()=>{let current=true;setPhotos([]);setLoading(true);void professional.photos(`/${resource}/${encodeURIComponent(id)}/fotos`).then(result=>{if(current)setPhotos(result.items);}).catch(()=>{if(current)setPhotos([]);}).finally(()=>{if(current)setLoading(false);});return()=>{current=false;};},[resource,id,version]);
  if(loading)return <div className={cover?'photo-cover bg-violet-50':'gallery-image bg-violet-50'} role="status" aria-label={`Carregando fotos de ${title}`}/>;
  if(!photos.length)return <>{fallback||null}</>;
  const selected=[...photos].sort((a,b)=>Number(b.principal)-Number(a.principal)||a.ordem-b.ordem);
  return cover?<PhotoImage photo={selected[0]} alt={selected[0].legenda||`Foto de ${title}`} variant="auto" className="photo-cover"/>:<PhotoGallery photos={selected} title={title}/>;
}

export default function PhotoManager({path,version,onChange,disabled=false}:{path:string;version:number;onChange:()=>Promise<void>;disabled?:boolean}) {
  const [photos,setPhotos]=useState<Photo[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
  const [file,setFile]=useState<File|null>(null),[preparing,setPreparing]=useState(false),[preview,setPreview]=useState(''),[caption,setCaption]=useState('');
  const inputId=useId();
  async function load(){setLoading(true);setError('');try{const result=await professional.photos(path);setPhotos(result.items);}catch(e){setError(messageOf(e));}finally{setLoading(false);}}
  useEffect(()=>{void load();},[path,version]);
  useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
  async function mutate(fn:()=>Promise<unknown>,message:string){if(busy)return;setBusy(true);setError('');setSaved('');try{await fn();setSaved(message);await onChange();await load();}catch(e){
    // Sem resposta (rede ou prazo), o servidor pode ter gravado mesmo assim: recarrega lista e versão antes de mostrar o erro.
    if(e instanceof ApiError&&e.status===0){await onChange().catch(()=>{});await load();}
    setError(messageOf(e));}finally{setBusy(false);}}
  // Fotos grandes (ex.: câmeras de 16 MP ou mais) são reduzidas no aparelho antes do envio.
  async function choose(next:File|null){setError('');setSaved('');setFile(null);if(!next)return;setPreparing(true);try{setFile(await preparePhoto(next));}catch(e){setError(e instanceof Error?e.message:'Não foi possível preparar a foto.');}finally{setPreparing(false);}}
  async function upload(event:React.FormEvent){event.preventDefault();if(!file)return;await mutate(async()=>{await professional.uploadPhoto(path,file,version,caption);setFile(null);setCaption('');const input=document.getElementById(inputId) as HTMLInputElement|null;if(input)input.value='';},'Foto enviada. Confira a situação e envie o cadastro para aprovação.');}
  return <section className="card flex flex-col gap-4" aria-label="Gerenciar fotos"><h2 className="font-display font-bold text-lg">Fotos</h2>
    <p className="text-sm text-gray-600">Até 10 fotos JPEG, PNG ou WebP. Fotos grandes são reduzidas automaticamente antes do envio. Fotos novas ficam disponíveis ao público após aprovação.</p>
    {error&&<ErrorNotice message={error} retry={()=>void load()}/>} {saved&&<p role="status" className="notice">{saved}</p>}
    {loading?<p role="status">Carregando fotos…</p>:!photos.length?<Empty>Nenhuma foto adicionada.</Empty>:<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{photos.map((photo,index)=><article key={photo.id} className="border border-gray-200 rounded-2xl p-3 flex flex-col gap-3">
      <PhotoImage photo={photo} alt={photo.legenda||`Foto ${index+1}`} thumbnail/>
      <p className="text-sm">{photo.legenda||`Foto ${index+1}`} {photo.principal&&<strong className="text-violet-700">· Capa</strong>}</p>
      <div className="flex flex-wrap gap-2"><button className="secondary-button text-xs" type="button" disabled={busy||disabled||photo.principal} onClick={()=>void mutate(()=>professional.patchPhoto(path,photo.id,{versao_esperada:version,principal:true}),'Capa atualizada.')}>Definir capa</button>
        <button className="secondary-button text-xs" type="button" disabled={busy||disabled||index===0} aria-label={`Mover foto ${index+1} para antes`} onClick={()=>void mutate(()=>professional.patchPhoto(path,photo.id,{versao_esperada:version,ordem:Math.max(0,photo.ordem-1)}),'Ordem atualizada.')}>Mover antes</button>
        <button className="secondary-button text-xs" type="button" disabled={busy||disabled||index===photos.length-1} aria-label={`Mover foto ${index+1} para depois`} onClick={()=>void mutate(()=>professional.patchPhoto(path,photo.id,{versao_esperada:version,ordem:Math.min(9,photo.ordem+1)}),'Ordem atualizada.')}>Mover depois</button>
        <button className="text-red-700 underline text-sm" type="button" disabled={busy||disabled} onClick={()=>{if(window.confirm('Remover esta foto do cadastro?'))void mutate(()=>professional.removePhoto(path,photo.id,version),'Foto removida.');}}>Remover foto</button></div>
    </article>)}</div>}
    <form onSubmit={upload} className="flex flex-col gap-3 border-t pt-4"><label className="field-label" htmlFor={inputId}>Selecionar foto<input id={inputId} className="form-input mt-2" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||disabled||photos.length>=10} onChange={event=>void choose(event.target.files?.[0]||null)}/></label>
      {preparing&&<p role="status" className="text-sm text-gray-600">Preparando foto…</p>}
      {preview&&<img src={preview} alt="Prévia da foto selecionada" className="max-h-64 object-contain rounded-xl bg-gray-50"/>}
      <label className="field-label">Legenda<input className="form-input mt-2" maxLength={150} value={caption} disabled={busy||disabled} onChange={event=>setCaption(event.target.value)}/></label>
      <button className="primary-button self-start" disabled={!file||busy||preparing||disabled||photos.length>=10}>{busy?'Enviando e processando…':'Enviar foto'}</button>
    </form></section>;
}
