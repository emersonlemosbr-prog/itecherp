import React, { useEffect, useState } from 'react'
import { ShieldCheck, Mail, CheckCircle2, Lock } from 'lucide-react'
import api from '../../api/client'

export default function AccountSecurityTab() {
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    api.get('/auth/account-security')
      .then(({ data }) => { if (active) setInfo(data) })
      .catch(() => { if (active) setError('Não foi possível carregar os métodos de acesso.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function handleLinkGoogle() {
    setError('')
    setSuccess('')
    if (!password.trim()) {
      setError('Informe sua senha atual antes de continuar com o Google.')
      return
    }
    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '43080907809-1ddca943lpqqgbnivdlf3qa40h42u8kk.apps.googleusercontent.com'
    if (!window.google?.accounts?.id) {
      setError('Serviço do Google ainda carregando. Tente novamente em instantes.')
      return
    }

    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: async (response) => {
        if (!response?.credential) return
        setBusy(true)
        setError('')
        try {
          const { data } = await api.post('/auth/google/link', {
            credential: response.credential,
            password,
          })
          setInfo((prev) => ({
            ...prev,
            googleLinked: true,
            googleEmail: data.googleEmail || prev?.googleEmail,
          }))
          setPassword('')
          setSuccess('Conta Google vinculada com sucesso!')
        } catch (err) {
          setError(err.response?.data?.error || 'Falha ao vincular conta Google.')
        } finally {
          setBusy(false)
        }
      },
    })
    window.google.accounts.id.prompt()
  }

  if (loading) {
    return <div className="card p-6 text-sm text-slate-500 dark:text-zinc-400">Carregando segurança e acesso...</div>
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5">
        <ShieldCheck size={20} className="text-[#FFBE0B]" />
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Segurança e acesso</h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">Gerencie seus métodos de acesso ao iTech Cloud.</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500">
          {success}
        </div>
      )}

      {/* E-mail e senha */}
      <section className="card p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0">
            <Mail size={18} className="text-slate-600 dark:text-zinc-300" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">E-mail e senha</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{info?.email || 'Usuário cadastrado'}</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-500">
          Ativo
        </span>
      </section>

      {/* Conta Google */}
      <section className="card p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {info?.googleLinked ? 'Conta Google vinculada' : 'Vincule sua conta Google'}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {info?.googleLinked
                  ? (info.googleEmail ? `Associada a ${info.googleEmail}` : 'Você já pode acessar o iTech Cloud com 1 clique pelo Google.')
                  : 'Acesse o iTech Cloud com sua conta Google, sem precisar digitar sua senha.'}
              </p>
            </div>
          </div>

          {info?.googleLinked && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-500 shrink-0">
              <CheckCircle2 size={13} /> Conta Google vinculada
            </span>
          )}
        </div>

        {!info?.googleLinked && info?.canLinkGoogle && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-3">
            <div className="max-w-sm">
              <label className="label flex items-center gap-1.5" htmlFor="google-link-password">
                <Lock size={13} /> Confirme sua senha atual
              </label>
              <input
                id="google-link-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha atual"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleLinkGoogle}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-gray-100 text-[#1f1f1f] font-semibold text-xs inline-flex items-center gap-2 border border-gray-200 transition-all cursor-pointer disabled:opacity-50"
            >
              <span>{busy ? 'Vinculando...' : 'Vincular conta Google'}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
