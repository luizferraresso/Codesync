import {useCallback,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {ErrorNotice} from './Page';
import {messageOf} from '../api/client';
import type {Fields} from '../api/professional';
import {CEP_FIELD_LABELS,UFS,cepDigits,isCompleteCep,maskCep} from '../lib/cep';
import {useCepAutofill,type CepState} from './useCepAutofill';

type Spec={name:string;label:string;kind?:'text'|'textarea'|'number'|'time'|'email'|'tel'|'select';max?:number;min?:number;step?:string;options?:string[];required?:boolean;wide?:boolean;hint?:string};
const hotel:Spec[]=[{name:'nome',label:'Nome da hospedagem',max:150,required:true},{name:'descricao',label:'Descrição',kind:'textarea',max:20000},{name:'categoria',label:'Categoria',kind:'select',options:['HOTEL','POUSADA','RESORT','APART_HOTEL','HOSTEL','OUTRO']},{name:'classificacao',label:'Classificação informada (1 a 5)',kind:'number',min:1,max:5},{name:'comodidades',label:'Comodidades (uma por linha)',kind:'textarea',max:8100},{name:'checkin_inicio',label:'Horário de check-in',kind:'time'},{name:'checkout_fim',label:'Horário de checkout',kind:'time'}];
// O CEP vem primeiro: ele preenche rua, bairro, cidade e UF; número e complemento ficam com o usuário.
const address:Spec[]=[{name:'cep',label:'CEP',max:9,wide:true,hint:'Digite ou cole o CEP; o endereço é buscado automaticamente. Todos os campos continuam editáveis.'},{name:'rua',label:'Rua ou logradouro',max:150,wide:true},{name:'numero',label:'Número',max:15},{name:'complemento',label:'Complemento',max:80},{name:'bairro',label:'Bairro',max:100},{name:'cidade',label:'Cidade',max:100},{name:'estado',label:'UF',kind:'select',options:['',...UFS]}];
const room:Spec[]=[{name:'nome',label:'Nome do tipo de quarto',max:120,required:true},{name:'tipo',label:'Tipo (por exemplo STANDARD)',max:80},{name:'descricao',label:'Descrição do quarto',kind:'textarea',max:20000},{name:'capacidade',label:'Capacidade de hóspedes',kind:'number',min:1,max:500},{name:'quantidade_camas',label:'Quantidade de camas',kind:'number',min:1,max:500},{name:'tamanho_m2',label:'Área em m²',kind:'number',min:0.01,max:99999.99,step:'0.01'},{name:'valor_diaria',label:'Diária (R$)',kind:'number',min:0,max:9999999999.99,step:'0.01'},{name:'quantidade_disponivel',label:'Quantidade disponível',kind:'number',min:0,max:65535},{name:'status',label:'Situação do quarto',kind:'select',options:['DISPONIVEL','INDISPONIVEL','MANUTENCAO']}];
const guide:Spec[]=[{name:'nome',label:'Nome profissional',max:120,required:true},{name:'descricao',label:'Apresentação profissional',kind:'textarea',max:20000},{name:'especialidade',label:'Especialidade',max:150},{name:'area_atuacao',label:'Área de atuação',max:150},{name:'servicos_oferecidos',label:'Serviços oferecidos',kind:'textarea',max:20000},{name:'valor_diaria',label:'Diária (R$), se informada',kind:'number',min:0,max:9999999999.99,step:'0.01'}];
const specs={hotel,address,room,guide};
function initialValues(initial:Fields,kind:keyof typeof specs):Record<string,string>{
  const result:Record<string,string>={};
  for(const field of specs[kind]){let value=initial[field.name];if(field.name==='comodidades'){if(typeof value==='string'){try{value=JSON.parse(value);}catch{value=[];}}value=Array.isArray(value)?value.join('\n'):'';}if(field.kind==='time'&&typeof value==='string')value=value.slice(0,5);result[field.name]=value==null?'':String(value);}
  if(kind==='hotel'&&!result.categoria)result.categoria='HOTEL';
  if(kind==='room'&&!result.status)result.status='DISPONIVEL';
  if(kind==='address')result.cep=maskCep(result.cep);
  return result;
}
// Erros conhecidos antes do envio, mostrados junto ao campo. O servidor repete todas as validações.
function fieldErrors(kind:keyof typeof specs,values:Record<string,string>):Record<string,string>{
  const errors:Record<string,string>={};
  for(const field of specs[kind])if(field.required&&!values[field.name]?.trim())errors[field.name]=`Informe ${field.label.toLocaleLowerCase('pt-BR')}.`;
  if(kind==='address'){const digits=cepDigits(values.cep||'');if(values.cep?.trim()&&!isCompleteCep(digits))errors.cep='O CEP precisa ter 8 dígitos.';}
  return errors;
}

function CepStatus({id,state,onRetry,onResolve}:{id:string;state:CepState;onRetry:()=>void;onResolve:ReturnType<typeof useCepAutofill>['resolve']}) {
  const stale=(state.kind==='invalid'||state.kind==='not-found'||state.kind==='unavailable')&&state.stale?' Os campos abaixo ainda são do endereço anterior: confira antes de salvar.':'';
  const text:Record<string,string>={
    loading:'Buscando endereço...',
    incomplete:'CEP incompleto: informe os 8 dígitos.',
    invalid:'CEP inválido. Confira os 8 dígitos ou preencha o endereço manualmente.',
    'not-found':'CEP não encontrado. Confira o número ou preencha o endereço manualmente.',
    unavailable:'Não foi possível consultar o CEP agora. Preencha o endereço manualmente ou tente de novo.',
  };
  if(state.kind==='idle')return <p id={id} className="cep-status" role="status" aria-live="polite"/>;
  if(state.kind!=='found')return <div id={id} className={`cep-status ${state.kind==='loading'?'is-loading':'is-warning'}`} role="status" aria-live="polite"><p>{text[state.kind]}{stale}</p>{state.kind==='unavailable'&&<button type="button" className="text-button" onClick={onRetry}>Tentar novamente</button>}</div>;
  return <div id={id} className="cep-status is-found" role="status" aria-live="polite">
    <p>Endereço encontrado. Confira os dados{state.reviewNumber?'':' e informe o número'}.</p>
    {state.missing&&<p>O CEP não informa {state.missing}: preencha manualmente.</p>}
    {state.reviewNumber&&<p><strong>O CEP mudou:</strong> confira o número e o complemento.</p>}
    {state.conflicts.map(conflict=><div key={conflict.field} className="cep-conflict"><p>Você digitou <strong>{conflict.current}</strong> em {CEP_FIELD_LABELS[conflict.field]}; o CEP indica <strong>{conflict.found}</strong>.</p>
      <div className="flex flex-wrap gap-2"><button type="button" className="secondary-button compact" onClick={()=>onResolve(conflict,true)}>Usar o do CEP</button><button type="button" className="text-button" onClick={()=>onResolve(conflict,false)}>Manter o que digitei</button></div></div>)}
  </div>;
}

export function ProfessionalForm({kind,initial={},onSave,disabled=false,label='Salvar rascunho',title,children}:{kind:keyof typeof specs;initial?:Fields;onSave:(fields:Fields)=>Promise<void>;disabled?:boolean;label?:string;title?:string;children?:ReactNode}) {
  const [values,setValues]=useState(()=>initialValues(initial,kind)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[dirty,setDirty]=useState(false),[errors,setErrors]=useState<Record<string,string>>({});
  const contacts=(initial.contatos||initial) as Fields;
  const [email,setEmail]=useState(String(contacts.email||'')),[phone,setPhone]=useState(String(contacts.telefone||''));
  const [publicEmail,setPublicEmail]=useState(Boolean(contacts.publicar_email)),[publicPhone,setPublicPhone]=useState(Boolean(contacts.publicar_telefone));
  const contactKind=kind==='hotel'||kind==='guide';
  const formId=useId(),formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  const changed=useCallback(()=>{setSaved(false);setDirty(true);},[]);
  const cep=useCepAutofill({enabled:kind==='address',values,setValues,onAutoChange:changed});
  function update(name:string,value:string){changed();if(errors[name])setErrors(({[name]:_,...rest})=>rest);
    if(kind==='address'&&name==='cep'){setValues({...values,cep:cep.onCepInput(value)});return;}
    if(kind==='address')cep.onFieldEdit(name);
    setValues({...values,[name]:value});}
  async function submit(event:React.FormEvent){event.preventDefault();if(busy)return;setError('');setSaved(false);
    const invalid=fieldErrors(kind,values);setErrors(invalid);
    const first=specs[kind].find(field=>invalid[field.name]);
    if(first){formRef.current?.querySelector<HTMLElement>(`[name="${first.name}"]`)?.focus();return;}
    // Salvar é sempre explícito; uma consulta de CEP ainda pendente é descartada para não mudar dados já enviados.
    cep.cancel();
    const fields:Fields={};
    const original=initialValues(initial,kind);
    for(const field of specs[kind]){const value=values[field.name]?.trim()||'';
      if(Object.keys(initial).length&&value===(original[field.name]?.trim()||''))continue;
      if(field.name==='comodidades'){fields.comodidades=value?value.split('\n').map(item=>item.trim()).filter(Boolean):[];continue;}
      if(value===''){if(initial[field.name]!=null)fields[field.name]=null;continue;}
      fields[field.name]=field.kind==='number'?Number(value):value;
    }
    if(kind==='address'){if(!initial.pais)fields.pais='BR';if(typeof fields.cep==='string')fields.cep=fields.cep.replace(/\D/g,'');}
    if(contactKind&&(email!==String(contacts.email||'')||phone!==String(contacts.telefone||'')||publicEmail!==Boolean(contacts.publicar_email)||publicPhone!==Boolean(contacts.publicar_telefone)))fields.contatos={email:email.trim()||null,telefone:phone.trim()||null,publicar_email:publicEmail,publicar_telefone:publicPhone};
    if(!Object.keys(fields).length){setError('Nenhuma alteração foi informada.');return;}
    setBusy(true);try{await onSave(fields);setSaved(true);setDirty(false);}catch(e){setError(messageOf(e));}finally{setBusy(false);}
  }
  const optionLabels:Record<string,string>={APART_HOTEL:'Apart-hotel',DISPONIVEL:'Disponível',INDISPONIVEL:'Indisponível',MANUTENCAO:'Manutenção'};
  const optionLabel=(value:string)=>optionLabels[value]||value.charAt(0)+value.slice(1).toLocaleLowerCase('pt-BR');
  const isCep=(field:Spec)=>kind==='address'&&field.name==='cep';
  return <form ref={formRef} onSubmit={submit} noValidate={kind==='address'} className="card professional-form flex flex-col gap-5">{title&&<h2 className="font-display font-semibold text-xl">{title}</h2>}
    {error&&<ErrorNotice message={error}/>} {saved&&<p role="status" className="notice">Dados salvos.</p>}
    <p className="form-intro text-sm text-gray-600">{kind==='address'?'Comece pelo CEP. Confira os dados preenchidos e salve esta etapa.':'Salve esta etapa para poder retomar o cadastro após sair. Antes de enviar, complete os campos e adicione as fotos.'}</p>
    <div className="grid gap-5 md:grid-cols-2">{specs[kind].map(field=>{
      const id=`${formId}-${field.name}`,errorId=`${id}-erro`,hintId=`${id}-dica`,statusId=`${id}-status`;
      const described=[field.hint?hintId:'',isCep(field)?statusId:'',errors[field.name]?errorId:''].filter(Boolean).join(' ')||undefined;
      const common={id,name:field.name,disabled:busy||disabled,'aria-invalid':errors[field.name]?true:undefined,'aria-describedby':described};
      return <div key={field.name} className={`field-label ${field.kind==='textarea'||field.name==='nome'||field.wide?'md:col-span-2':''}`}>
      <label htmlFor={id}>{field.label}{field.required?' *':''}</label>
      {field.hint&&<span id={hintId} className="field-hint">{field.hint}</span>}
      {field.kind==='textarea'?<textarea {...common} className="form-input mt-2 min-h-28" value={values[field.name]} maxLength={field.max} onChange={event=>update(field.name,event.target.value)}/>
      :field.kind==='select'?<select {...common} className="form-input mt-2" value={values[field.name]} onChange={event=>update(field.name,event.target.value)}>{field.options?.map(option=><option key={option} value={option}>{option?(field.name==='estado'?option:optionLabel(option)):'Selecione'}</option>)}</select>
      :isCep(field)?<input {...common} className="form-input mt-2 cep-input" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" maxLength={9} value={values.cep} onChange={event=>update('cep',event.target.value)} onBlur={cep.onCepBlur} onPaste={event=>{const text=event.clipboardData.getData('text');if(text){event.preventDefault();update('cep',text);}}}/>
      :<input {...common} className="form-input mt-2" type={field.kind||'text'} value={values[field.name]} required={field.required} maxLength={field.kind==='number'?undefined:field.max} min={field.min} max={field.kind==='number'?field.max:undefined} step={field.step||(field.kind==='number'?'1':undefined)} onChange={event=>update(field.name,event.target.value)}/>}
      {errors[field.name]&&<span id={errorId} className="field-error">{errors[field.name]}</span>}
      {isCep(field)&&<CepStatus id={statusId} state={cep.state} onRetry={cep.retry} onResolve={cep.resolve}/>}
    </div>;})}</div>
    {children}
    {contactKind&&<fieldset className="border border-gray-200 rounded-xl p-4 grid md:grid-cols-2 gap-4"><legend className="font-semibold px-2">Contatos profissionais</legend>
      <label className="field-label">E-mail profissional<input type="email" className="form-input mt-2" maxLength={190} value={email} disabled={busy||disabled} onChange={event=>{changed();setEmail(event.target.value);}}/></label>
      <label className="field-label">Telefone profissional<input type="tel" className="form-input mt-2" maxLength={20} value={phone} disabled={busy||disabled} onChange={event=>{changed();setPhone(event.target.value);}}/></label>
      <label className="text-sm flex gap-2 items-center"><input type="checkbox" checked={publicEmail} disabled={busy||disabled} onChange={event=>{changed();setPublicEmail(event.target.checked);}}/>Mostrar e-mail no catálogo</label>
      <label className="text-sm flex gap-2 items-center"><input type="checkbox" checked={publicPhone} disabled={busy||disabled} onChange={event=>{changed();setPublicPhone(event.target.checked);}}/>Mostrar telefone no catálogo</label>
      <p className="text-xs text-gray-500 md:col-span-2">Esses contatos são da ficha profissional e não alteram seu e-mail de login.</p>
    </fieldset>}
    <button className="primary-button self-start" disabled={busy||disabled||(!dirty&&Object.keys(initial).length>0)}>{busy?'Salvando…':label}</button>
  </form>;
}
