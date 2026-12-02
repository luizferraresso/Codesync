import {useEffect,useState,type ReactNode} from 'react';
import {ErrorNotice} from './Page';
import {messageOf} from '../api/client';
import type {Fields} from '../api/professional';

type Spec={name:string;label:string;kind?:'text'|'textarea'|'number'|'time'|'email'|'tel'|'select';max?:number;min?:number;step?:string;options?:string[];required?:boolean};
const hotel:Spec[]=[{name:'nome',label:'Nome da hospedagem',max:150,required:true},{name:'descricao',label:'Descrição',kind:'textarea',max:20000},{name:'categoria',label:'Categoria',kind:'select',options:['HOTEL','POUSADA','RESORT','APART_HOTEL','HOSTEL','OUTRO']},{name:'classificacao',label:'Classificação informada (1 a 5)',kind:'number',min:1,max:5},{name:'comodidades',label:'Comodidades (uma por linha)',kind:'textarea',max:8100},{name:'checkin_inicio',label:'Horário de check-in',kind:'time'},{name:'checkout_fim',label:'Horário de checkout',kind:'time'}];
const address:Spec[]=[{name:'rua',label:'Rua',max:150},{name:'numero',label:'Número',max:15},{name:'complemento',label:'Complemento',max:80},{name:'bairro',label:'Bairro',max:100},{name:'cidade',label:'Cidade',max:100},{name:'estado',label:'UF',kind:'select',options:['','AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']},{name:'cep',label:'CEP (8 dígitos)',max:9}];
const room:Spec[]=[{name:'nome',label:'Nome do tipo de quarto',max:120,required:true},{name:'tipo',label:'Tipo (por exemplo STANDARD)',max:80},{name:'descricao',label:'Descrição do quarto',kind:'textarea',max:20000},{name:'capacidade',label:'Capacidade de hóspedes',kind:'number',min:1,max:500},{name:'quantidade_camas',label:'Quantidade de camas',kind:'number',min:1,max:500},{name:'tamanho_m2',label:'Área em m²',kind:'number',min:0.01,max:99999.99,step:'0.01'},{name:'valor_diaria',label:'Diária (R$)',kind:'number',min:0,max:9999999999.99,step:'0.01'},{name:'quantidade_disponivel',label:'Quantidade disponível',kind:'number',min:0,max:65535},{name:'status',label:'Situação do quarto',kind:'select',options:['DISPONIVEL','INDISPONIVEL','MANUTENCAO']}];
const guide:Spec[]=[{name:'nome',label:'Nome profissional',max:120,required:true},{name:'descricao',label:'Apresentação profissional',kind:'textarea',max:20000},{name:'especialidade',label:'Especialidade',max:150},{name:'area_atuacao',label:'Área de atuação',max:150},{name:'servicos_oferecidos',label:'Serviços oferecidos',kind:'textarea',max:20000},{name:'valor_diaria',label:'Diária (R$), se informada',kind:'number',min:0,max:9999999999.99,step:'0.01'}];
const specs={hotel,address,room,guide};
function initialValues(initial:Fields,kind:keyof typeof specs):Record<string,string>{
  const result:Record<string,string>={};
  for(const field of specs[kind]){let value=initial[field.name];if(field.name==='comodidades'){if(typeof value==='string'){try{value=JSON.parse(value);}catch{value=[];}}value=Array.isArray(value)?value.join('\n'):'';}if(field.kind==='time'&&typeof value==='string')value=value.slice(0,5);result[field.name]=value==null?'':String(value);}
  if(kind==='hotel'&&!result.categoria)result.categoria='HOTEL';
  if(kind==='room'&&!result.status)result.status='DISPONIVEL';
  return result;
}

export function ProfessionalForm({kind,initial={},onSave,disabled=false,label='Salvar rascunho',title,children}:{kind:keyof typeof specs;initial?:Fields;onSave:(fields:Fields)=>Promise<void>;disabled?:boolean;label?:string;title?:string;children?:ReactNode}) {
  const [values,setValues]=useState(()=>initialValues(initial,kind)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[dirty,setDirty]=useState(false);
  const contacts=(initial.contatos||initial) as Fields;
  const [email,setEmail]=useState(String(contacts.email||'')),[phone,setPhone]=useState(String(contacts.telefone||''));
  const [publicEmail,setPublicEmail]=useState(Boolean(contacts.publicar_email)),[publicPhone,setPublicPhone]=useState(Boolean(contacts.publicar_telefone));
  const contactKind=kind==='hotel'||kind==='guide';
  useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  function changed(){setSaved(false);setDirty(true);}
  async function submit(event:React.FormEvent){event.preventDefault();if(busy)return;setError('');setSaved(false);const fields:Fields={};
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
  return <form onSubmit={submit} className="card professional-form flex flex-col gap-5">{title&&<h2 className="font-display font-semibold text-xl">{title}</h2>}
    {error&&<ErrorNotice message={error}/>} {saved&&<p role="status" className="notice">Dados salvos.</p>}
    <p className="form-intro text-sm text-gray-600">Salve esta etapa para poder retomar o cadastro após sair. Antes de enviar, complete os campos e adicione as fotos.</p>
    <div className="grid gap-5 md:grid-cols-2">{specs[kind].map(field=><label key={field.name} className={`field-label ${field.kind==='textarea'||field.name==='nome'?'md:col-span-2':''}`}>{field.label}{field.required?' *':''}
      {field.kind==='textarea'?<textarea className="form-input mt-2 min-h-28" value={values[field.name]} maxLength={field.max} disabled={busy||disabled} onChange={event=>{changed();setValues({...values,[field.name]:event.target.value});}}/>:field.kind==='select'?<select className="form-input mt-2" value={values[field.name]} disabled={busy||disabled} onChange={event=>{changed();setValues({...values,[field.name]:event.target.value});}}>{field.options?.map(option=><option key={option} value={option}>{option?(field.name==='estado'?option:optionLabel(option)):'Selecione'}</option>)}</select>:<input className="form-input mt-2" type={field.kind||'text'} value={values[field.name]} required={field.required} maxLength={field.kind==='number'?undefined:field.max} min={field.min} max={field.kind==='number'?field.max:undefined} step={field.step||(field.kind==='number'?'1':undefined)} disabled={busy||disabled} onChange={event=>{changed();setValues({...values,[field.name]:event.target.value});}}/>}
    </label>)}</div>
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
