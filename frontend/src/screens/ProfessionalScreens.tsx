import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import {professional,operationKey,stateOf,type Fields,type HotelApplication,type ManagedHotel,type ManagedRoom,type ProfessionalRecord,type PublicationState} from '../api/professional';
import {messageOf} from '../api/client';
import {useAuth} from '../context/AuthContext';
import {useCatalog} from '../context/CatalogContext';
import {Page,Empty,ErrorNotice} from '../components/Page';
import {ProfessionalForm} from '../components/ProfessionalForms';
import PhotoManager from '../components/PhotoManager';
import GuideBookings from '../components/GuideBookings';
import HotelReservations from '../components/HotelReservations';

function useRemote<T>(loader:()=>Promise<T>,dependencies:unknown[]) {
  const [data,setData]=useState<T|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const generation=useRef(0);
  async function refresh(){const current=++generation.current;setLoading(true);setError('');try{const result=await loader();if(current===generation.current)setData(result);return result;}catch(e){if(current===generation.current)setError(messageOf(e));throw e;}finally{if(current===generation.current)setLoading(false);}}
  useEffect(()=>{setData(null);void refresh().catch(()=>{});return()=>{generation.current++;};},dependencies);
  return {data,loading,error,refresh};
}
const labels:Record<string,string>={RASCUNHO:'Rascunho',ENVIADA:'Enviado para aprovação',EM_ANALISE:'Em análise',APROVADA:'Aprovado',REPROVADA:'Reprovado',PENDENTE:'Pendente'};
function Status({state,reason}:{state:string;reason?:string|null}) {
  const next:Record<string,string>={RASCUNHO:'Complete os dados e as fotos. Depois, envie o cadastro para aprovação.',ENVIADA:'Cadastro enviado. Aguarde a análise da equipe.',EM_ANALISE:'A equipe está conferindo os dados do cadastro.',APROVADA:'Cadastro aprovado e disponível no catálogo.',REPROVADA:'Confira o motivo, corrija os dados e envie novamente.'};
  return <div className="publication-status"><span className={'status-badge status-'+state}>Situação: {labels[state]||state}</span>{reason&&<p className="!text-red-700"><strong>Motivo:</strong> {reason}</p>}<p>{next[state]||'Confira a situação do cadastro.'}</p><p className="text-xs">Alterações de apresentação e fotos aguardam nova aprovação antes de aparecer no catálogo.</p></div>;
}
function RemoteState({loading,error,retry,children}:{loading:boolean;error:string;retry:()=>void;children:ReactNode}){return <>{error&&<ErrorNotice message={error} retry={retry}/>} {loading&&<p role="status" className="notice">Carregando cadastro…</p>} <div className="contents" aria-busy={loading}>{children}</div></>;}
function SectionTabs({value,onChange,labels:items}:{value:string;onChange:(value:string)=>void;labels:[string,string][]}) {
  return <nav aria-label="Seções do cadastro" className="section-tabs">{items.map(([key,label])=><button type="button" key={key} aria-current={value===key?'page':undefined} onClick={()=>onChange(key)}>{label}</button>)}</nav>;
}

function ApplicationProgress({steps,step,enabled,onChange}:{steps:string[];step:number;enabled:boolean;onChange:(step:number)=>void}) {
  return <nav aria-label="Etapas do cadastro" className="application-progress">
    <div className="progress-summary"><strong>{steps[step]}</strong><span>Etapa {step+1} de {steps.length}</span></div>
    <div className="progress-track" aria-hidden="true"><span style={{width:((step+1)/steps.length*100)+'%'}}/></div>
    <div className="progress-steps">{steps.map((label,index)=><button type="button" key={label} disabled={!enabled&&index>0} aria-label={(index+1)+'. '+label} aria-current={step===index?'step':undefined} className="progress-step" onClick={()=>onChange(index)}><span className="step-number" aria-hidden="true">{index+1}</span><span className="step-label" aria-hidden="true">{['Dados','Endereço','Quartos','Fotos','Revisão'][index]}</span></button>)}</div>
  </nav>;
}

export function HotelHomeScreen(){
  const {user}=useAuth();
  const remote=useRemote(async()=>{const applications=await professional.applications();const hotels=user?.tipo_usuario==='GESTOR_HOSPEDAGEM'||user?.tipo_usuario==='ADMIN'?await professional.hotels():{items:[]};return {applications:applications.items,hotels:hotels.items};},[user?.id_usuario]);
  return <Page title="Área da hospedagem" back="/app/profile"><p className="text-gray-600">Mantenha seus dados, quartos e fotos. Os rascunhos salvos ficam disponíveis para continuar depois.</p>
    <Link className="primary-button text-center self-start" to="/hotel/cadastrar">Cadastrar minha hospedagem</Link>
    <RemoteState {...remote} retry={()=>void remote.refresh().catch(()=>{})}>{remote.data&&<>
      <h2 className="font-display font-bold text-lg">Minhas solicitações</h2>{!remote.data.applications.length?<Empty>Nenhuma solicitação cadastrada.</Empty>:remote.data.applications.map(item=><Link key={item.id} to={`/hotel/solicitacoes/${item.id}`} className="card"><strong>{String(item.hotel.dados.nome||'Hospedagem em cadastro')}</strong><p className="text-sm text-gray-500 mt-2">{labels[item.estado]||item.estado}</p><span className="text-violet-700 text-sm underline">Continuar cadastro</span></Link>)}
      <h2 className="font-display font-bold text-lg">Hospedagens que administro</h2>{!remote.data.hotels.length?<Empty>Os hotéis vinculados à sua conta aparecerão aqui após a aprovação.</Empty>:remote.data.hotels.map(item=><Link key={item.id_hotel} to={`/hotel/gerenciar/${item.id_hotel}`} className="card"><strong>{String(item.dados.nome||'Hospedagem')}</strong><p className="text-sm text-gray-500 mt-2">{labels[stateOf(item)]}</p><span className="text-violet-700 text-sm underline">Gerenciar hospedagem</span></Link>)}
    </>}</RemoteState></Page>;
}

function RoomsEditor({rooms,version,photosBase,onCreate,onPatch,onChange}:{rooms:ManagedRoom[];version:number;photosBase:(room:ManagedRoom)=>string;onCreate:(fields:Fields)=>Promise<unknown>;onPatch:(room:ManagedRoom,fields:Fields)=>Promise<unknown>;onChange:()=>Promise<void>}) {
  const [selected,setSelected]=useState(''),[newRoom,setNewRoom]=useState(false);
  return <section className="flex flex-col gap-4"><h2 className="font-display font-bold text-lg">Tipos de quarto</h2><p className="text-sm text-gray-600">Cada cadastro representa um tipo de quarto e sua quantidade disponível. Salve os dados e adicione ao menos uma foto antes do envio.</p>
    {!rooms.length&&<Empty>Nenhum tipo de quarto cadastrado.</Empty>}
    {rooms.map(room=><article key={room.id_tipo_quarto} className="card flex flex-col gap-4"><div className="flex flex-wrap gap-3 justify-between items-center"><div><h3 className="font-bold">{String(room.dados.nome||'Quarto em cadastro')}</h3><p className="text-xs text-gray-500">{String(room.dados.capacidade||'—')} hóspedes · {String(room.dados.quantidade_disponivel??0)} unidades</p></div><button type="button" className="secondary-button" onClick={()=>setSelected(selected===room.id_tipo_quarto?'':room.id_tipo_quarto)}>{selected===room.id_tipo_quarto?'Fechar edição':'Editar quarto e fotos'}</button></div>
      {selected===room.id_tipo_quarto&&<><ProfessionalForm key={`${room.id_tipo_quarto}-${room.versao}`} kind="room" initial={room.dados} title="Dados do quarto" label="Salvar quarto" onSave={async fields=>{await onPatch(room,fields);await onChange();}}/><PhotoManager path={photosBase(room)} version={room.versao||version} onChange={onChange}/></>}
    </article>)}
    <button className="secondary-button self-start" type="button" onClick={()=>setNewRoom(!newRoom)}>{newRoom?'Cancelar novo quarto':'Adicionar tipo de quarto'}</button>
    {newRoom&&<ProfessionalForm kind="room" title="Novo tipo de quarto" label="Salvar novo quarto" onSave={async fields=>{await onCreate(fields);await onChange();setNewRoom(false);}}/>}
  </section>;
}

export function HotelApplicationScreen(){
  const {applicationId}=useParams(),navigate=useNavigate(),location=useLocation(),{retry:refreshCatalog}=useCatalog();
  const remote=useRemote(()=>applicationId?professional.application(applicationId):Promise.resolve(null),[applicationId]);
  const [step,setStep]=useState<number>((location.state as {step?:number}|null)?.step||0),[cnpj,setCnpj]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false);
  const submissionKey=useRef(operationKey());
  const item=remote.data;
  async function reload(){await remote.refresh();refreshCatalog();}
  async function saveHotel(hotel:Fields){if(applicationId&&item){await professional.patchApplication(applicationId,{versao_esperada:item.versao,hotel,...(cnpj?{cnpj}:{})});await reload();setStep(1);}else{const saved=await professional.createApplication({hotel,...(cnpj?{cnpj}:{})});navigate(`/hotel/solicitacoes/${saved.id}`,{replace:true,state:{step:1}});setStep(1);}}
  async function send(){if(!item||!applicationId||busy)return;setBusy(true);setError('');try{await professional.submitApplication(applicationId,item.versao,submissionKey.current);submissionKey.current=operationKey();setSent(true);await reload();}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  const steps=['Dados da hospedagem','Endereço','Quartos e fotos','Fotos da hospedagem','Revisar e enviar'];
  return <Page title={applicationId?'Cadastro da hospedagem':'Cadastrar minha hospedagem'} back="/hotel"><ApplicationProgress steps={steps} step={step} enabled={Boolean(applicationId)} onChange={setStep}/>
    {applicationId&&<RemoteState {...remote} retry={()=>void reload().catch(()=>{})}>{item&&<Status state={item.estado} reason={item.motivo}/>}</RemoteState>}
    {(!applicationId||item)&&<>
      {step===0&&<ProfessionalForm key={`hotel-${item?.versao||0}`} kind="hotel" initial={item?.hotel.dados} title="Dados da hospedagem" label="Salvar dados e continuar" onSave={saveHotel}><label className="field-label border-t border-gray-100 pt-5">CNPJ do responsável (opcional)<input className="form-input mt-2" autoComplete="off" value={cnpj} maxLength={18} onChange={event=>setCnpj(event.target.value)}/><span className="block text-xs text-gray-500 font-normal mt-2">Preencha somente um documento válido e autorizado. Ele não aparecerá no catálogo.</span></label></ProfessionalForm>}
      {step===1&&item&&applicationId&&<ProfessionalForm key={`address-${item.versao}`} kind="address" initial={item.hotel.endereco||{}} title="Endereço comercial" label="Salvar endereço e continuar" onSave={async endereco=>{await professional.patchApplication(applicationId,{versao_esperada:item.versao,endereco});await reload();setStep(2);}}/>}
      {step===2&&item&&applicationId&&<><RoomsEditor rooms={item.quartos} version={item.versao} photosBase={room=>`/solicitacoes-hospedagem/${applicationId}/quartos/${room.id_tipo_quarto}/fotos`} onCreate={fields=>professional.createApplicationRoom(applicationId,fields)} onPatch={(room,quarto)=>professional.patchApplicationRoom(applicationId,room.id_tipo_quarto,{versao_esperada:room.versao,quarto})} onChange={reload}/><button className="secondary-button self-start" onClick={()=>setStep(3)}>Continuar para fotos da hospedagem</button></>}
      {step===3&&item&&applicationId&&<><PhotoManager path={`/solicitacoes-hospedagem/${applicationId}/fotos`} version={item.hotel.versao||item.versao} onChange={reload}/><button className="secondary-button self-start" onClick={()=>setStep(4)}>Revisar cadastro</button></>}
      {step===4&&item&&<section className="card flex flex-col gap-4"><h2 className="font-display font-bold text-lg">Revisar e enviar</h2><p><strong>{String(item.hotel.dados.nome||'Hospedagem')}</strong></p><p>{String(item.hotel.endereco?.cidade||'Cidade não informada')} / {String(item.hotel.endereco?.estado||'UF não informada')}</p><p>{item.quartos.length} tipos de quarto cadastrados.</p><p className="text-sm text-gray-600">Confira descrição, endereço, quartos e fotos. A equipe administrativa analisará o cadastro antes da publicação. Seus dados já salvos permanecem disponíveis se precisar entrar novamente.</p>
        {error&&<ErrorNotice message={error}/>} {sent&&<p role="status" className="notice">Cadastro enviado para aprovação.</p>}
        <button className="primary-button self-start" disabled={busy||item.estado==='ENVIADA'||item.estado==='EM_ANALISE'||item.estado==='APROVADA'} onClick={()=>void send()}>{busy?'Enviando…':'Enviar para aprovação'}</button>
      </section>}
    </>}
  </Page>;
}

export function ManagedHotelScreen(){
  const {hotelId=''}=useParams(),{retry:refreshCatalog}=useCatalog();
  const remote=useRemote(async()=>({hotel:await professional.hotel(hotelId),rooms:(await professional.rooms(hotelId)).items}),[hotelId]);
  const [section,setSection]=useState('dados'),[error,setError]=useState(''),[busy,setBusy]=useState(false);const key=useRef(operationKey());
  async function reload(){await remote.refresh();refreshCatalog();}
  const item=remote.data;
  async function send(){if(!item||busy)return;setBusy(true);setError('');try{await professional.submitHotel(hotelId,item.hotel.versao,key.current);key.current=operationKey();await reload();}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  return <Page title="Gerenciar hospedagem" back="/hotel"><RemoteState {...remote} retry={()=>void reload().catch(()=>{})}>{item&&<><Status state={stateOf(item.hotel)} reason={item.hotel.motivo||item.hotel.motivo_reprovacao}/><SectionTabs value={section} onChange={setSection} labels={ [['dados','Dados'],['endereco','Endereço'],['quartos','Quartos'],['fotos','Fotos'],['reservas','Reservas'],['situacao','Situação']] }/>
    {section==='reservas'&&<HotelReservations hotelId={hotelId}/>}
    {section==='dados'&&<ProfessionalForm key={`hotel-${item.hotel.versao}`} kind="hotel" initial={item.hotel.dados} title="Dados da hospedagem" label="Salvar alterações" onSave={async hotel=>{await professional.patchHotel(hotelId,{versao_esperada:item.hotel.versao,hotel});await reload();}}/>}
    {section==='endereco'&&<ProfessionalForm key={`address-${item.hotel.versao}`} kind="address" initial={item.hotel.endereco||{}} title="Endereço comercial" label="Salvar endereço" onSave={async endereco=>{await professional.patchHotel(hotelId,{versao_esperada:item.hotel.versao,endereco});await reload();}}/>}
    {section==='quartos'&&<RoomsEditor rooms={item.rooms} version={item.hotel.versao} photosBase={room=>`/minhas-hospedagens/${hotelId}/quartos/${room.id_tipo_quarto}/fotos`} onCreate={fields=>professional.createRoom(hotelId,fields)} onPatch={(room,quarto)=>professional.patchRoom(hotelId,room.id_tipo_quarto,{versao_esperada:room.versao,quarto})} onChange={reload}/>}
    {section==='fotos'&&<PhotoManager path={`/minhas-hospedagens/${hotelId}/fotos`} version={item.hotel.versao} onChange={reload}/>}
    {section==='situacao'&&<section className="card flex flex-col gap-4"><h2 className="font-bold">Publicação</h2><p className="text-sm text-gray-600">Após completar os dados e fotos, envie o cadastro para a análise administrativa.</p>{error&&<ErrorNotice message={error}/>}<button className="primary-button self-start" disabled={busy||['ENVIADA','EM_ANALISE','APROVADA'].includes(stateOf(item.hotel))} onClick={()=>void send()}>{busy?'Enviando…':'Enviar para aprovação'}</button></section>}
  </>}</RemoteState></Page>;
}

export function GuideAreaScreen(){
  const {retry:refreshCatalog}=useCatalog();const remote=useRemote(()=>professional.myGuide(),[]);
  const location=useLocation();
  const [section,setSection]=useState(location.pathname.split('/')[2]||'resumo'),[error,setError]=useState(''),[busy,setBusy]=useState(false);const key=useRef(operationKey());
  async function reload(){await remote.refresh();refreshCatalog();}
  const item=remote.data;
  async function send(){if(!item||busy)return;setBusy(true);setError('');try{await professional.submitGuide(item.versao,key.current);key.current=operationKey();await reload();}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  return <Page title="Área do guia" back="/app/profile"><RemoteState {...remote} retry={()=>void reload().catch(()=>{})}>{item&&<><Status state={stateOf(item)} reason={item.motivo||item.motivo_reprovacao}/><SectionTabs value={section} onChange={setSection} labels={ [['resumo','Resumo'],['contratacoes','Contratações'],['cadastro','Meu cadastro'],['fotos','Fotos'],['situacao','Situação da aprovação']] }/>
    {section==='resumo'&&<section className="card flex flex-col gap-4"><h2 className="font-display font-bold text-lg">{String(item.dados.nome||'Minha ficha profissional')}</h2><p>{String(item.dados.descricao||'Complete sua apresentação profissional.')}</p><p className="text-sm text-gray-500">Mantenha sua especialidade, região de atuação, serviços e fotos atualizados.</p><button className="primary-button self-start" onClick={()=>setSection('cadastro')}>Editar meu cadastro</button><Link to="/app/security" className="text-violet-700 underline">Segurança da conta</Link></section>}
    {section==='cadastro'&&<ProfessionalForm key={item.versao} kind="guide" initial={item.dados} title="Meu cadastro profissional" label="Salvar alterações" onSave={async alteracoes=>{await professional.patchGuide({versao_esperada:item.versao,alteracoes});await reload();}}/>}
    {section==='contratacoes'&&<GuideBookings/>}
    {section==='fotos'&&<PhotoManager path="/guias/me/fotos" version={item.versao} onChange={reload}/>}
    {section==='situacao'&&<section className="card flex flex-col gap-4"><h2 className="font-bold">Enviar ou reenviar para aprovação</h2><p className="text-sm text-gray-600">Complete nome, apresentação, especialidade, área de atuação, serviços e adicione ao menos uma foto. Em caso de reprovação, corrija os dados e envie novamente.</p>{error&&<ErrorNotice message={error}/>}<button className="primary-button self-start" disabled={busy||['ENVIADA','EM_ANALISE','APROVADA'].includes(stateOf(item))} onClick={()=>void send()}>{busy?'Enviando…':'Enviar para aprovação'}</button></section>}
  </>}</RemoteState></Page>;
}

export function AdminRegistrationsScreen(){
  const [type,setType]=useState(''),[state,setState]=useState('ENVIADA'),[offset,setOffset]=useState(0);
  const remote=useRemote(()=>professional.adminEntries(type,state,offset),[type,state,offset]);
  return <Page title="Administração de cadastros" back="/app/profile"><div className="card grid gap-4 sm:grid-cols-2"><label className="field-label">Tipo de cadastro<select className="form-input mt-2" value={type} onChange={event=>{setType(event.target.value);setOffset(0);}}><option value="">Todos</option><option value="HOTEL">Hospedagens</option><option value="GUIA">Guias</option></select></label><label className="field-label">Situação<select className="form-input mt-2" value={state} onChange={event=>{setState(event.target.value);setOffset(0);}}><option value="">Todas</option>{(['RASCUNHO','ENVIADA','APROVADA','REPROVADA'] as PublicationState[]).map(item=><option key={item} value={item}>{labels[item]}</option>)}</select></label></div>
    <RemoteState {...remote} retry={()=>void remote.refresh().catch(()=>{})}>{remote.data&&<>{!remote.data.items.length?<Empty>Nenhum cadastro corresponde aos filtros.</Empty>:remote.data.items.map(item=><Link key={`${item.dominio}:${item.id}`} to={`/app/admin/cadastros/${item.dominio}/${item.id}`} className="card admin-entry"><div><p className="eyebrow">{item.dominio==='HOTEL'?'Hospedagem':'Guia'}</p><h2>{item.nome}</h2></div><span className={'status-badge status-'+item.estado}>{labels[item.estado]||item.estado}</span><span className="text-sm text-violet-700 font-semibold">Analisar cadastro</span></Link>)}<nav aria-label="Paginação de cadastros" className="flex gap-3"><button className="secondary-button" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-20))}>Anterior</button><button className="secondary-button" disabled={!remote.data.hasMore} onClick={()=>setOffset(offset+20)}>Próxima</button></nav></>}</RemoteState>
  </Page>;
}

export function AdminRegistrationDetailScreen(){
  const {domain='',recordId=''}=useParams(),{retry:refreshCatalog}=useCatalog();
  const remote=useRemote(()=>professional.adminDetail(domain,recordId),[domain,recordId]);
  const [section,setSection]=useState('dados'),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const key=useRef(operationKey());
  async function reload(){await remote.refresh();refreshCatalog();}
  const detail=remote.data,record=detail?.hotel||detail?.guia;
  async function decide(decision:string){if(!record||busy)return;setError('');if(decision==='REPROVADA'&&reason.trim().length<10){setError('Informe um motivo de reprovação com pelo menos 10 caracteres.');return;}setBusy(true);setMessage('');try{await professional.decide(domain,recordId,record.versao,decision,reason.trim(),key.current);key.current=operationKey();await reload();setMessage(decision==='APROVADA'?'Cadastro aprovado e publicado.':'Cadastro reprovado. O titular poderá corrigir e reenviar.');}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  return <Page title="Analisar cadastro" back="/app/admin/cadastros"><RemoteState {...remote} retry={()=>void reload().catch(()=>{})}>{detail&&record&&<><Status state={stateOf(record)} reason={record.motivo||record.motivo_reprovacao}/><SectionTabs value={section} onChange={setSection} labels={domain==='HOTEL'?[['dados','Dados'],['endereco','Endereço'],['quartos','Quartos'],['fotos','Fotos'],['decisao','Aprovar ou reprovar']]:[['dados','Dados'],['fotos','Fotos'],['decisao','Aprovar ou reprovar']]}/>
    {section==='dados'&&<ProfessionalForm key={record.versao} kind={domain==='HOTEL'?'hotel':'guide'} initial={record.dados} title="Correção administrativa" label="Salvar correção" onSave={async fields=>{await professional.adminPatch(domain,recordId,{versao_esperada:record.versao,...(domain==='HOTEL'?{hotel:fields}:{alteracoes:fields})});await reload();}}/>}
    {section==='endereco'&&detail.hotel&&<ProfessionalForm key={record.versao} kind="address" initial={detail.hotel.endereco||{}} label="Salvar endereço" onSave={async endereco=>{await professional.adminPatch(domain,recordId,{versao_esperada:record.versao,endereco});await reload();}}/>}
    {section==='quartos'&&detail.hotel&&<RoomsEditor rooms={detail.quartos||[]} version={record.versao} photosBase={room=>`/minhas-hospedagens/${recordId}/quartos/${room.id_tipo_quarto}/fotos`} onCreate={fields=>professional.createRoom(recordId,fields)} onPatch={(room,quarto)=>professional.patchRoom(recordId,room.id_tipo_quarto,{versao_esperada:room.versao,quarto})} onChange={reload}/>}
    {section==='fotos'&&<PhotoManager path={domain==='HOTEL'?`/minhas-hospedagens/${recordId}/fotos`:`/admin/guias/${recordId}/fotos`} version={record.versao} onChange={reload}/>}
    {section==='decisao'&&<section className="card flex flex-col gap-4"><h2 className="font-display font-bold text-lg">Decisão administrativa</h2><p className="text-sm text-gray-600">Confira dados, endereço, quartos e fotos antes de aprovar. A decisão fica registrada na auditoria.</p>{stateOf(record)!=='ENVIADA'&&!message&&<p role="status" className="notice">{stateOf(record)==='RASCUNHO'?'Este cadastro ainda está em rascunho. O titular precisa completar os dados, adicionar fotos e clicar em Enviar para aprovação; depois disso a decisão fica disponível aqui.':stateOf(record)==='APROVADA'?'Este cadastro já está aprovado. Uma nova decisão só fica disponível quando o titular enviar alterações.':'Este cadastro foi reprovado. A decisão volta a ficar disponível quando o titular corrigir e reenviar.'}</p>}
      {error&&<ErrorNotice message={error}/>} {message&&<p role="status" className="notice">{message}</p>}
      <label className="field-label">Motivo da reprovação<textarea className="form-input mt-2 min-h-28" value={reason} maxLength={500} onChange={event=>setReason(event.target.value)} placeholder="Explique o que precisa ser corrigido, sem documentos ou senhas."/></label>
      <div className="flex flex-wrap gap-3"><button className="primary-button" disabled={busy||stateOf(record)!=='ENVIADA'} onClick={()=>void decide('APROVADA')}>{busy?'Registrando…':'Aprovar cadastro'}</button><button className="secondary-button" disabled={busy||stateOf(record)!=='ENVIADA'} onClick={()=>void decide('REPROVADA')}>Reprovar cadastro</button></div>
    </section>}
  </>}</RemoteState></Page>;
}
