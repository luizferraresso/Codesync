import {useEffect,useId,useState,type ReactNode} from 'react';
import {readMedia} from '../api';
import {professional,type Photo} from '../api/professional';
import {messageOf} from '../api/client';
import {Empty,ErrorNotice} from './Page';
import {preparePhoto} from '../lib/photo-resize';

export function PhotoImage({photo,alt,thumbnail=false,className='w-full h-48 object-cover rounded-xl'}:{photo:Photo;alt:string;thumbnail?:boolean;className?:string}) {
  const [source,setSource]=useState('');
  const value=(thumbnail?photo.thumbnail_url:photo.url_leitura)||photo.url_leitura||'';
  useEffect(()=>{const controller=new AbortController();let local='';setSource('');
    if(value)void readMedia(value,controller.signal).then(blob=>{if(!controller.signal.aborted){local=URL.createObjectURL(blob);setSource(local);}}).catch(()=>{});
    return()=>{controller.abort();if(local)URL.revokeObjectURL(local);};
  },[value]);
  return source?<img src={source} alt={alt} className={className} loading="lazy"/>:<div className={`${className} bg-violet-50 flex items-center justify-center text-sm text-gray-500`} role="img" aria-label={alt}>Imagem indisponível</div>;
}

export function PhotoGallery({photos,title}:{photos:Photo[];title:string}) {
  if(!photos.length)return null;
  return <section aria-label={`Fotos de ${title}`} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{[...photos].sort((a,b)=>Number(b.principal)-Number(a.principal)||a.ordem-b.ordem).map(photo=><figure key={photo.id}><PhotoImage photo={photo} alt={photo.legenda||title}/>{photo.legenda&&<figcaption className="text-xs text-gray-600 mt-2">{photo.legenda}</figcaption>}</figure>)}</section>;
}

export function PublishedPhotos({resource,id,title,version,cover=false,fallback}:{resource:'hoteis'|'quartos'|'guias';id:string;title:string;version?:number;cover?:boolean;fallback?:ReactNode}) {
  const [photos,setPhotos]=useState<Photo[]>([]);
  useEffect(()=>{let current=true;void professional.photos(`/${resource}/${encodeURIComponent(id)}/fotos`).then(result=>{if(current)setPhotos(result.items);}).catch(()=>{if(current)setPhotos([]);});return()=>{current=false;};},[resource,id,version]);
  if(!photos.length)return <>{fallback||null}</>;
  const selected=[...photos].sort((a,b)=>Number(b.principal)-Number(a.principal)||a.ordem-b.ordem);
  return cover?<PhotoImage photo={selected[0]} alt={`Foto de ${title}`} thumbnail className="w-full h-40 md:h-48 object-cover rounded-2xl"/>:<PhotoGallery photos={selected} title={title}/>;
}

export default function PhotoManager({path,version,onChange,disabled=false}:{path:string;version:number;onChange:()=>Promise<void>;disabled?:boolean}) {
  const [photos,setPhotos]=useState<Photo[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
  const [file,setFile]=useState<File|null>(null),[preparing,setPreparing]=useState(false),[preview,setPreview]=useState(''),[caption,setCaption]=useState('');
  const inputId=useId();
  async function load(){setLoading(true);setError('');try{const result=await professional.photos(path);setPhotos(result.items);}catch(e){setError(messageOf(e));}finally{setLoading(false);}}
  useEffect(()=>{void load();},[path,version]);
  useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
  async function mutate(fn:()=>Promise<unknown>,message:string){if(busy)return;setBusy(true);setError('');setSaved('');try{await fn();setSaved(message);await onChange();await load();}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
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
