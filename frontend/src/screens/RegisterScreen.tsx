import { useRef, useState } from "react"
import { useNavigate, Link } from "react-router-dom"
import AuthLayout from "../components/AuthLayout"
import { api } from "../api"
import { messageOf } from "../api/client"
import { ErrorNotice } from "../components/Page"
import { FieldError, PasswordPair, errorProps, focusFirstError, type FieldErrors } from "../components/FormFields"
import { isValidCpf, passwordError } from "../lib/validation"
import { maskCpf, maskPhone } from "../lib/masks"

const ORDER = ["name", "cpf", "birth", "phone", "email", "password", "confirm"]

/** Validação local, na ordem dos campos; o servidor repete todas as regras. */
export function registerErrors(form: Record<string, string>, today = new Date().toISOString().slice(0, 10)): FieldErrors {
  const errors: FieldErrors = {}
  if (!form.name.trim()) errors.name = "Informe seu nome completo."
  if (!isValidCpf(form.cpf)) errors.cpf = "Informe um CPF válido."
  if (!form.birth) errors.birth = "Informe sua data de nascimento."
  else if (form.birth > today) errors.birth = "A data de nascimento não pode estar no futuro."
  if (form.phone.replace(/\D/g, "").length < 10) errors.phone = "Informe o telefone com DDD."
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = "Informe um e-mail válido."
  const invalidPassword = passwordError(form.password)
  if (invalidPassword) errors.password = invalidPassword
  if (form.password !== form.confirm) errors.confirm = "As senhas precisam ser iguais."
  return errors
}

export default function RegisterScreen() {
  const type = "client"
  const [error, setError] = useState("")
  const [errors, setErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement>(null)

  const [form, setForm] = useState({ name: "", cpf: "", birth: "", phone: "", email: "", password: "", confirm: "" })

  const update = (k: string, v: string) => { setForm((p) => ({ ...p, [k]: v })); if (errors[k]) setErrors(({ [k]: _, ...rest }) => rest) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError("")
    const found = registerErrors(form)
    setErrors(found)
    const first = focusFirstError(formRef.current, ORDER, found)
    if (first) { setError(`Confira os campos destacados. ${found[first]}`); return }
    setLoading(true)
    try {
      await api.register({ nome: form.name.trim(), email: form.email.trim().toLowerCase(), cpf: form.cpf,
        senha: form.password, telefone: form.phone || null, data_nascimento: form.birth || null })
      navigate("/login", { replace: true, state: { registered: true } })
    } catch (error) { setError(messageOf(error)) }
    finally { setLoading(false) }
  }

  const chooseType = (type: "client" | "guide") => {
    if (type === "guide") navigate("/register/guia")
  }

  return <AuthLayout title="Novas viagens. Boas histórias." subtitle="Encontre hospedagens e conheça guias para o seu próximo destino." back="/login" heading="Criar Conta">
    <div className="auth-type-selector">{(["client","guide"] as const).map(value => <button key={value} type="button" onClick={() => chooseType(value)} aria-pressed={type === value} className={type === value ? "bg-white text-violet-800 shadow-sm" : "text-gray-600"}>{value === "client" ? "Sou Cliente" : "Sou Guia"}</button>)}</div>
    <form ref={formRef} onSubmit={handleSubmit} noValidate>
      {error && <ErrorNotice message={error} />}
      <div><label htmlFor="cadastro-nome">Nome completo</label><input id="cadastro-nome" className="form-input mt-2" maxLength={120} autoComplete="name" value={form.name} onChange={event => update("name",event.target.value)} required {...errorProps("name", errors)} /><FieldError name="name" errors={errors} /></div>
      <div><label htmlFor="cadastro-cpf">CPF</label><input id="cadastro-cpf" className="form-input mt-2" inputMode="numeric" autoComplete="off" value={form.cpf} onChange={event => update("cpf",maskCpf(event.target.value))} required {...errorProps("cpf", errors)} /><FieldError name="cpf" errors={errors} /></div>
      <div className="booking-grid">
        <div><label htmlFor="cadastro-nascimento">Data de nascimento</label><input id="cadastro-nascimento" className="form-input mt-2" type="date" autoComplete="bday" max={new Date().toISOString().slice(0,10)} value={form.birth} onChange={event => update("birth",event.target.value)} required {...errorProps("birth", errors)} /><FieldError name="birth" errors={errors} /></div>
        <div><label htmlFor="cadastro-telefone">Telefone com DDD</label><input id="cadastro-telefone" className="form-input mt-2" type="tel" autoComplete="tel" value={form.phone} onChange={event => update("phone",maskPhone(event.target.value))} required {...errorProps("phone", errors)} /><FieldError name="phone" errors={errors} /></div>
      </div>
      <div><label htmlFor="cadastro-email">E-mail</label><input id="cadastro-email" className="form-input mt-2" type="email" maxLength={190} autoComplete="email" value={form.email} onChange={event => update("email",event.target.value)} required {...errorProps("email", errors)} /><FieldError name="email" errors={errors} /></div>
      <PasswordPair password={form.password} confirm={form.confirm} onPassword={value => update("password", value)} onConfirm={value => update("confirm", value)} errors={errors} disabled={loading} />
      <button type="submit" disabled={loading} className="primary-button w-full">{loading ? "Criando conta..." : "Criar Conta"}</button>
    </form>
    <p className="auth-footer">Já tem conta? <Link to="/login" className="text-violet-700 font-semibold">Entrar</Link></p>
  </AuthLayout>;
}
