import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, AlertCircle, Loader2, Mail } from 'lucide-react'
import api from '../api/client'
import itechCloudVerticalLogo from '../assets/itechcloud-logo-vertical.png'

export default function ActivateAccount() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''

  const [status, setStatus] = useState(token ? 'loading' : 'error')
  const [message, setMessage] = useState(
    token ? 'Validando seu link de ativação...' : 'Link de ativação inválido ou ausente.'
  )
  const [resendEmail, setResendEmail] = useState('')
  const [resendLoading, setResendLoading] = useState(false)
  const [resendFeedback, setResendFeedback] = useState('')

  useEffect(() => {
    if (!token) return
    let cancelled = false

    async function activate() {
      try {
        const { data } = await api.post('/auth/activate-account', { token })
        if (cancelled) return
        setStatus('success')
        setMessage(data.message || 'Conta ativada com sucesso! Você já pode fazer login no iTech Cloud.')
      } catch (err) {
        if (cancelled) return
        setStatus('error')
        setMessage(err.response?.data?.error || 'Não foi possível ativar sua conta. O link pode ter expirado.')
      }
    }

    activate()
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleResend(e) {
    e.preventDefault()
    if (!resendEmail.trim()) return
    setResendLoading(true)
    setResendFeedback('')
    try {
      const { data } = await api.post('/auth/resend-activation', { email: resendEmail.trim() })
      setResendFeedback(
        data.message || 'Se o e-mail informado estiver pendente de ativação, enviaremos um novo link em instantes.'
      )
    } catch (err) {
      setResendFeedback(err.response?.data?.error || 'Não foi possível solicitar o reenvio agora.')
    } finally {
      setResendLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex justify-center bg-[#0a0a0a] text-white pt-10 pb-12 px-4 font-['Inter',sans-serif]">
      <div className="w-full max-w-[420px]">
        <div className="flex flex-col items-center mb-6">
          <Link to="/" title="iTechCloud">
            <img
              src={itechCloudVerticalLogo}
              alt="iTechCloud"
              className="h-[135px] sm:h-[160px] w-auto object-contain"
            />
          </Link>
        </div>

        <div className="bg-[#111111] border border-white/[0.08] rounded-2xl p-6 sm:p-7 shadow-2xl shadow-black/80 text-center">
          {status === 'loading' && (
            <div className="flex flex-col items-center gap-3 py-4">
              <Loader2 size={32} className="text-[#FFBE0B] animate-spin" />
              <p className="text-sm text-gray-300">{message}</p>
            </div>
          )}

          {status === 'success' && (
            <div className="flex flex-col items-center gap-4 py-2">
              <CheckCircle2 size={40} className="text-emerald-400" />
              <h1 className="text-lg font-bold text-white">Conta ativada!</h1>
              <p className="text-sm text-gray-300 leading-relaxed">{message}</p>
              <Link
                to="/login"
                className="w-full h-11 mt-2 px-4 rounded-full bg-[#FFBE0B] hover:bg-[#f5b400] text-[#0a0a0a] font-bold text-sm flex items-center justify-center transition-all"
              >
                Ir para o Login
              </Link>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col items-center gap-4 py-2">
              <AlertCircle size={40} className="text-rose-400" />
              <h1 className="text-lg font-bold text-white">Não foi possível ativar</h1>
              <p className="text-sm text-gray-300 leading-relaxed">{message}</p>

              <form onSubmit={handleResend} className="w-full mt-2 space-y-3 text-left">
                <label className="block text-xs font-semibold text-gray-300">
                  Solicitar novo e-mail de ativação
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    type="email"
                    required
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="seu@email.com"
                    className="w-full h-11 bg-[#1a1a1a] border border-white/[0.08] rounded-xl pl-10 pr-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FFBE0B]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resendLoading}
                  className="w-full h-11 px-4 rounded-full bg-[#FFBE0B] hover:bg-[#f5b400] text-[#0a0a0a] font-bold text-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  {resendLoading ? 'Enviando...' : 'Reenviar link de ativação'}
                </button>
              </form>

              {resendFeedback && (
                <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3 w-full">
                  {resendFeedback}
                </p>
              )}

              <Link to="/login" className="text-xs text-gray-400 hover:text-[#FFBE0B] mt-2">
                Voltar para o login
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
