import { useState } from "react"
import { useNavigate, Link } from "react-router-dom"
import AuthLayout from "../components/AuthLayout"
import { api } from "../api"
import { messageOf } from "../api/client"
import { ErrorNotice } from "../components/Page"
import { isValidCpf, passwordError } from "../lib/validation"
import { maskCpf, maskPhone } from "../lib/masks"

export default function RegisterScreen() {
  const type = "client"
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const [form, setForm] = useState({
    name: "",
    cpf: "",
    birth: "",
    phone: "",
    email: "",
    password: "",
    confirm: "",
  })

  const update = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError("")
    if (!isValidCpf(form.cpf)) { setError("Informe um CPF válido."); return }
    const invalidPassword = passwordError(form.password)
    if (invalidPassword) { setError(invalidPassword); return }
    if (form.password !== form.confirm) { setError("As senhas precisam ser iguais."); return }
    if (form.birth && form.birth > new Date().toISOString().slice(0, 10)) { setError("A data de nascimento não pode estar no futuro."); return }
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
    <p className="auth-panel-intro">Como você quer usar o HospedJá?</p>
    <div className="auth-type-selector">{(["client","guide"] as const).map(value => <button key={value} type="button" onClick={() => chooseType(value)} aria-pressed={type === value} className={type === value ? "bg-white text-violet-800 shadow-sm" : "text-gray-600"}>{value === "client" ? "Sou Cliente" : "Sou Guia"}</button>)}</div>
    <form onSubmit={handleSubmit}>
      {error && <ErrorNotice message={error} />}
      <label>Nome completo<input className="form-input mt-2" maxLength={120} autoComplete="name" value={form.name} onChange={event => update("name",event.target.value)} required /></label>
      <label>CPF<input className="form-input mt-2" inputMode="numeric" autoComplete="off" value={form.cpf} onChange={event => update("cpf",maskCpf(event.target.value))} required /></label>
      <div className="booking-grid">
        <label>Data de nascimento<input className="form-input mt-2" type="date" autoComplete="bday" max={new Date().toISOString().slice(0,10)} value={form.birth} onChange={event => update("birth",event.target.value)} required /></label>
        <label>Telefone com DDD<input className="form-input mt-2" type="tel" autoComplete="tel" value={form.phone} onChange={event => update("phone",maskPhone(event.target.value))} required /></label>
      </div>
      <label>E-mail<input className="form-input mt-2" type="email" maxLength={190} autoComplete="email" value={form.email} onChange={event => update("email",event.target.value)} required /></label>
      <div><label>Senha<input className="form-input mt-2" type="password" minLength={10} maxLength={72} autoComplete="new-password" aria-describedby="register-password-help" value={form.password} onChange={event => update("password",event.target.value)} required /></label><p id="register-password-help" className="text-xs text-gray-500 mt-2">Use pelo menos 10 caracteres.</p></div>
      <label>Confirmar senha<input className="form-input mt-2" type="password" minLength={10} maxLength={72} autoComplete="new-password" value={form.confirm} onChange={event => update("confirm",event.target.value)} required /></label>
      <button type="submit" disabled={loading} className="primary-button w-full">{loading ? "Criando conta..." : "Criar Conta"}</button>
    </form>
    <p className="auth-footer">Já tem conta? <Link to="/login" className="text-violet-700 font-semibold">Entrar</Link></p>
  </AuthLayout>;
}
