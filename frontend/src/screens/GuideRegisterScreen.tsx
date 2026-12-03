
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import AuthLayout from '../components/AuthLayout';
import { api } from '../api';
import { messageOf } from '../api/client';
import { ErrorNotice } from '../components/Page';
import { FieldError, PasswordPair, errorProps, focusFirstError, type FieldErrors } from '../components/FormFields';
import { registerErrors } from './RegisterScreen';
import { maskCpf, maskPhone } from '../lib/masks';

export default function GuideRegisterScreen() {
  const navigate = useNavigate();

  const [error, setError] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const [form, setForm] = useState({
    name: '',
    cpf: '',
    birth: '',
    phone: '',
    email: '',
    password: '',
    confirm: '',
    especialidade: '',
    areaAtuacao: '',
    descricao: '',
    servicos: '',
  });

  const update = (key: string, value: string) => {
    setForm(previous => ({ ...previous, [key]: value }));
    if (errors[key]) setErrors(({ [key]: _, ...rest }) => rest);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setError('');
    // Mesmas regras do cadastro de cliente, com erro junto ao campo e foco no primeiro.
    const found = registerErrors(form);
    setErrors(found);
    const first = focusFirstError(formRef.current, ['name', 'cpf', 'birth', 'phone', 'email', 'password', 'confirm'], found);
    if (first) { setError(`Confira os campos destacados. ${found[first]}`); return; }

    setLoading(true);

    try {
      const result = await api.registerGuide({
        nome: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        cpf: form.cpf,
        senha: form.password,
        telefone: form.phone || null,
        data_nascimento: form.birth || null,
        especialidade: form.especialidade.trim() || undefined,
        area_atuacao: form.areaAtuacao.trim() || undefined,
        descricao: form.descricao.trim() || undefined,
        servicos_oferecidos: form.servicos.trim() || undefined,
      });

      setSuccessMessage(
        result.message ||
          'Conta de guia criada. Para enviar à aprovação, entre com sua conta, abra Perfil → Área do guia, adicione ao menos uma foto e clique em Enviar para aprovação.',
      );
    } catch (submitError) {
      setError(messageOf(submitError));
    } finally {
      setLoading(false);
    }
  };

  if (successMessage) return <AuthLayout title="Cadastro recebido!" subtitle="Seu conhecimento pode transformar a experiência de quem viaja." heading="Tudo certo com seu cadastro">
    <p role="status" className="notice">{successMessage}</p>
    <div className="card mt-6"><h2 className="font-semibold mb-3">Próxima etapa</h2><ol className="list-decimal pl-5 space-y-3 text-sm text-gray-600"><li>Entre com o e-mail e a senha que você acabou de criar.</li><li>Abra Perfil, depois Área do guia, e confira seus dados.</li><li>Em Fotos, adicione ao menos uma foto.</li><li>Em Situação, clique em Enviar para aprovação.</li></ol><p className="text-sm text-gray-600 mt-4">Depois da aprovação da equipe HospedJá, seu perfil aparece no catálogo de guias.</p></div>
    <button type="button" onClick={() => navigate('/login',{replace:true})} className="primary-button w-full mt-6">Ir para o login</button><Link to="/app/home" className="secondary-button w-full mt-3">Voltar ao início</Link>
  </AuthLayout>;

  return <AuthLayout title="Seu próximo encontro com o mundo." subtitle="Compartilhe seu conhecimento e apresente o melhor da sua região." back="/login" heading="Cadastro de guia">
    <p className="auth-panel-intro">Crie sua conta e comece sua ficha profissional.</p>
    <form ref={formRef} onSubmit={handleSubmit} noValidate>
      {error && <ErrorNotice message={error} />}
      <fieldset className="flex flex-col gap-4"><legend className="form-section-title mb-3">Dados da conta</legend>
        <div><label htmlFor="guia-nome">Nome completo</label><input id="guia-nome" className="form-input mt-2" maxLength={120} autoComplete="name" value={form.name} onChange={event => update('name',event.target.value)} required {...errorProps('name', errors)} /><FieldError name="name" errors={errors} /></div>
        <div><label htmlFor="guia-cpf">CPF</label><input id="guia-cpf" className="form-input mt-2" autoComplete="off" inputMode="numeric" value={form.cpf} onChange={event => update('cpf',maskCpf(event.target.value))} required {...errorProps('cpf', errors)} /><FieldError name="cpf" errors={errors} /></div>
        <div className="booking-grid">
          <div><label htmlFor="guia-nascimento">Data de nascimento</label><input id="guia-nascimento" className="form-input mt-2" type="date" autoComplete="bday" max={new Date().toISOString().slice(0,10)} value={form.birth} onChange={event => update('birth',event.target.value)} required {...errorProps('birth', errors)} /><FieldError name="birth" errors={errors} /></div>
          <div><label htmlFor="guia-telefone">Telefone com DDD</label><input id="guia-telefone" className="form-input mt-2" type="tel" autoComplete="tel" value={form.phone} onChange={event => update('phone',maskPhone(event.target.value))} required {...errorProps('phone', errors)} /><FieldError name="phone" errors={errors} /></div>
        </div>
        <div><label htmlFor="guia-email">E-mail</label><input id="guia-email" className="form-input mt-2" type="email" maxLength={190} autoComplete="email" value={form.email} onChange={event => update('email',event.target.value)} required {...errorProps('email', errors)} /><FieldError name="email" errors={errors} /></div>
        <PasswordPair password={form.password} confirm={form.confirm} onPassword={value => update('password', value)} onConfirm={value => update('confirm', value)} errors={errors} disabled={loading} />
      </fieldset>
      <fieldset className="flex flex-col gap-5 border-t border-gray-100 pt-5"><legend className="form-section-title">Sua apresentação profissional</legend>
        <label>Especialidade<input className="form-input mt-2" maxLength={120} value={form.especialidade} onChange={event => update('especialidade',event.target.value)} placeholder="Ex.: ecoturismo" /></label>
        <label>Área de atuação<input className="form-input mt-2" maxLength={150} value={form.areaAtuacao} onChange={event => update('areaAtuacao',event.target.value)} placeholder="Cidade e região" /></label>
        <label>Descrição profissional<textarea className="form-input mt-2" rows={4} maxLength={2000} value={form.descricao} onChange={event => update('descricao',event.target.value)} /></label>
        <label>Serviços oferecidos<textarea className="form-input mt-2" rows={3} maxLength={2000} value={form.servicos} onChange={event => update('servicos',event.target.value)} /></label>
      </fieldset>
      <p className="notice">Depois de criar sua conta, entre na Área do guia, adicione fotos e envie a ficha para aprovação. Seu perfil só aparece no catálogo depois da aprovação.</p>
      <button type="submit" disabled={loading} className="primary-button w-full">{loading ? 'Enviando cadastro...' : 'Enviar cadastro'}</button>
    </form><p className="auth-footer">Já tem conta? <Link to="/login" className="font-semibold text-violet-700">Entrar</Link></p>
  </AuthLayout>;
}
