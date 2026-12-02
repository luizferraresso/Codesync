import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {ErrorNotice} from '../components/Page';
import AuthLayout from '../components/AuthLayout';
import {professional,operationKey} from '../api/professional';
import {messageOf} from '../api/client';
import {passwordError} from '../lib/validation';
import {PasswordPair,focusFirstError,type FieldErrors} from '../components/FormFields';
import {useAuth} from '../context/AuthContext';

export function ForgotPasswordScreen(){
  const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');setMessage('');try{const result=await professional.forgotPassword(email.trim().toLowerCase());setMessage(result.message||'Se houver uma conta elegível, enviaremos as instruções de recuperação.');}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  return <AuthLayout title="Recuperar senha" subtitle="Vamos ajudar você a voltar aos seus planos." back="/login" heading="Esqueceu sua senha?"><form className="flex flex-col gap-5" onSubmit={submit}><p className="text-sm text-gray-600">Informe o e-mail da sua conta. Se ela estiver elegível, você receberá um link para definir uma nova senha.</p>{error&&<ErrorNotice message={error}/>} {message&&<p role="status" className="notice">{message}</p>}
    <label className="field-label">E-mail da conta<input className="form-input mt-2" type="email" autoComplete="email" maxLength={190} required value={email} onChange={event=>setEmail(event.target.value)} disabled={busy}/></label>
    <button className="primary-button" disabled={busy}>{busy?'Solicitando…':'Enviar instruções'}</button><Link className="text-violet-700 underline text-center" to="/login">Voltar ao login</Link>
  </form></AuthLayout>;
}

export function ResetPasswordScreen(){
  const location=useLocation(),navigate=useNavigate(),{logout}=useAuth();
  const [token,setToken]=useState(()=>new URLSearchParams(location.search).get('token')||'');
  const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false),[errors,setErrors]=useState<FieldErrors>({});const key=useRef(operationKey());const formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    // HashRouter mantém o token no fragmento; remover também do histórico assim que lido.
    if(location.search)navigate('/reset-password',{replace:true});
    const previous=document.querySelector<HTMLMetaElement>('meta[name="referrer"]');const old=previous?.content;
    const meta=previous||document.createElement('meta');meta.name='referrer';meta.content='no-referrer';if(!previous)document.head.appendChild(meta);
    return()=>{if(previous)previous.content=old||'';else meta.remove();};
  },[location.search,navigate]);
  async function submit(event:React.FormEvent){event.preventDefault();if(busy||!token)return;setError('');const found:FieldErrors={};const invalid=passwordError(password);if(invalid)found.nova_senha=invalid;if(password!==confirm)found.confirmar_senha='As senhas precisam ser iguais.';setErrors(found);const first=focusFirstError(formRef.current,['nova_senha','confirmar_senha'],found);if(first){setError(found[first]);return;}setBusy(true);try{await professional.resetPassword(token,password,confirm,key.current);setToken('');setPassword('');setConfirm('');logout('Senha redefinida. Entre com sua nova senha.');setDone(true);}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
  return <AuthLayout title="Definir nova senha" subtitle="Um novo acesso para continuar suas descobertas." back="/login" heading="Crie sua nova senha">{done?<section className="card flex flex-col gap-4"><p role="status" className="notice">Senha redefinida com sucesso. As sessões anteriores foram encerradas.</p><Link className="primary-button text-center" to="/login">Entrar com a nova senha</Link></section>:!token?<section className="card flex flex-col gap-4"><ErrorNotice message="Abra o link recebido por e-mail. Se ele expirou ou já foi utilizado, solicite uma nova recuperação."/><Link className="primary-button text-center" to="/forgot-password">Solicitar novo link</Link></section>:<form ref={formRef} className="flex flex-col gap-5" onSubmit={submit} noValidate><p className="text-sm text-gray-600">O link é temporário e só pode ser utilizado uma vez.</p>{error&&<ErrorNotice message={error}/>}<PasswordPair label="Nova senha" confirmLabel="Confirmar nova senha" names={['nova_senha','confirmar_senha']} password={password} confirm={confirm} onPassword={value=>{setPassword(value);setErrors({});}} onConfirm={value=>{setConfirm(value);setErrors({});}} errors={errors} disabled={busy}/><button className="primary-button" disabled={busy}>{busy?'Redefinindo…':'Salvar nova senha'}</button></form>}</AuthLayout>;
}
