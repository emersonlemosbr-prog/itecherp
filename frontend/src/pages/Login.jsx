import api from '../api/client'
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Lock, Mail, Eye, EyeOff, AlertCircle, CheckCircle2, Store } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import itechCloudVerticalLogo from '../assets/itechcloud-logo-vertical.png'

export default function Login() {
  const { login, establishSession } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [mode, setMode] = useState(() => (searchParams.get('modo') === 'cadastro' ? 'register' : 'login')) // 'login' | 'register'
  const [storeName, setStoreName] = useState('')

  useEffect(() => {
    const modo = searchParams.get('modo')
    if (modo === 'cadastro') setMode('register')
    else if (modo === 'login') setMode('login')
  }, [searchParams])
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [loading, setLoading] = useState(false)

  function switchMode(nextMode) {
    setMode(nextMode)
    setError('')
    setSuccessMsg('')
    setPassword('')
    setConfirmPassword('')
  }

  async function handleLogin(e) {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    setLoading(true)
    try {
      await login(identifier, password)
      let destination = '/dashboard'
      try {
        const { data } = await api.get('/settings')
        const configuredHome = data?.settings?.system?.home
        if (configuredHome && configuredHome !== '/') {
          destination = configuredHome
        }
      } catch (settingsErr) {
        console.warn('Configurações não puderam ser carregadas após o login, usando rota padrão:', settingsErr)
      }
      navigate(destination)
    } catch (err) {
      const code = err.response?.data?.code
      if (code === 'STORE_PENDING') {
        navigate('/aguardando-ativacao')
        return
      }
      let msg = err.response?.data?.error
      if (!msg) {
        if (err.message === 'Network Error' || err.code === 'ERR_NETWORK') {
          msg = 'Não foi possível conectar ao servidor. Verifique sua conexão com a internet.'
        } else {
          msg = 'Não foi possível entrar. Tente novamente.'
        }
      }
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  async function handleRegister(e) {
    e.preventDefault()
    setError('')
    setSuccessMsg('')

    if (!storeName.trim()) {
      setError('Informe o nome da loja.')
      return
    }
    if (password.length < 6) {
      setError('A senha deve ter no mínimo 6 caracteres.')
      return
    }
    if (password !== confirmPassword) {
      setError('A confirmação de senha não confere.')
      return
    }
    if (!acceptedTerms) {
      setError('É necessário aceitar os termos e a política de privacidade.')
      return
    }

    setLoading(true)
    try {
      const email = identifier.trim()
      const { data } = await api.post('/auth/register-store', {
        storeName: storeName.trim(),
        email,
        erpPassword: password,
        confirmErpPassword: confirmPassword,
      })
      if (data?.requiresActivation) {
        setSuccessMsg(
          data.message || 'Cadastro realizado! Enviamos um e-mail com o link para ativar sua conta.'
        )
        setMode('login')
        setPassword('')
        setConfirmPassword('')
        return
      }
      try {
        await login(email, password)
        navigate('/dashboard', { replace: true })
      } catch {
        setSuccessMsg('Conta criada com sucesso! Use seu e-mail e senha para entrar.')
        setMode('login')
        setPassword('')
        setConfirmPassword('')
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível criar sua conta. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  const [googleReady, setGoogleReady] = useState(() => Boolean(window.google?.accounts?.id))
  const modeRef = useRef(mode)
  const storeNameRef = useRef(storeName)
  const googleButtonRef = useRef(null)
  const gisInitializedRef = useRef(false)

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  useEffect(() => {
    storeNameRef.current = storeName
  }, [storeName])

  useEffect(() => {
    let cancelled = false
    let pollTimer = null

    const googleClientId =
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      '43080907809-1ddca943lpqqgbnivdlf3qa40h42u8kk.apps.googleusercontent.com'

    const handleCredentialResponse = async (response) => {
      if (!response?.credential) return

      const currentMode = modeRef.current
      const currentStoreName = storeNameRef.current.trim()

      console.info('[GOOGLE_AUTH] Credencial recebida', { mode: currentMode })

      if (currentMode === 'register' && !currentStoreName) {
        setError('Informe o nome da loja antes de cadastrar com Google.')
        return
      }

      setLoading(true)
      setError('')
      setSuccessMsg('')

      try {
        console.info('[GOOGLE_AUTH] Enviando POST /api/auth/google', {
          autoCreate: currentMode === 'register',
        })
        const { data } = await api.post('/auth/google', {
          credential: response.credential,
          autoCreate: currentMode === 'register',
          ...(currentMode === 'register' ? { storeName: currentStoreName } : {}),
        })

        console.info('[GOOGLE_AUTH] Resposta recebida', {
          status: data?.status || 'authenticated',
          hasToken: Boolean(data?.token),
          hasUser: Boolean(data?.user),
        })

        if (data?.token && data?.user) {
          establishSession(data)
          console.info('[GOOGLE_AUTH] Sessão estabelecida')
          console.info('[GOOGLE_AUTH] Redirecionando para /dashboard')
          navigate('/dashboard', { replace: true })
          return
        }

        if (data?.status === 'new_store' || data?.code === 'NEEDS_REGISTRATION') {
          setMode('register')
          setError('Nenhuma conta encontrada para este Google. Preencha o nome da loja e clique no botão do Google para iniciar seu teste grátis.')
          return
        }

        if (data?.status === 'needs_link_confirmation' || data?.code === 'NEEDS_LINKING') {
          const pwd = window.prompt(
            data.message || 'Informe a senha atual da sua loja para vincular o Google:'
          )
          if (!pwd) return
          const { data: linkData } = await api.post('/auth/google', {
            credential: response.credential,
            linkPassword: pwd,
          })
          if (linkData?.token && linkData?.user) {
            establishSession(linkData)
            console.info('[GOOGLE_AUTH] Sessão estabelecida')
            console.info('[GOOGLE_AUTH] Redirecionando para /dashboard')
            navigate('/dashboard', { replace: true })
            return
          }
          setError(linkData?.error || 'Não foi possível vincular a conta Google.')
          return
        }

        setError(data?.error || 'Falha ao autenticar com Google.')
      } catch (err) {
        const errData = err.response?.data
        if (errData?.code === 'STORE_SUSPENDED') {
          navigate('/loja-suspensa', { state: errData })
          return
        }
        if (errData?.code === 'STORE_PENDING') {
          navigate('/aguardando-ativacao', { state: errData })
          return
        }
        setError(errData?.error || 'Erro ao autenticar com Google. Tente novamente.')
      } finally {
        setLoading(false)
      }
    }

    const initAndRenderGoogleButton = () => {
      if (cancelled) return false
      const gis = window.google?.accounts?.id
      if (!gis || !googleButtonRef.current) return false

      if (!gisInitializedRef.current) {
        gis.initialize({
          client_id: googleClientId,
          callback: handleCredentialResponse,
        })
        gisInitializedRef.current = true
      }

      const containerWidth = googleButtonRef.current.parentElement?.clientWidth || 340
      googleButtonRef.current.innerHTML = ''
      gis.renderButton(googleButtonRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: Math.min(340, containerWidth),
        text: 'signin_with',
        logo_alignment: 'center',
      })
      setGoogleReady(true)
      return true
    }

    if (!initAndRenderGoogleButton()) {
      let attempts = 0
      pollTimer = setInterval(() => {
        attempts += 1
        if (initAndRenderGoogleButton() || attempts >= 25) {
          clearInterval(pollTimer)
        }
      }, 200)
    }

    return () => {
      cancelled = true
      if (pollTimer) clearInterval(pollTimer)
    }
  }, [mode, establishSession, navigate])

  return (
    <div className="min-h-screen flex justify-center bg-[#0a0a0a] text-white pt-8 sm:pt-12 pb-10 px-4 relative overflow-x-hidden font-['Inter',sans-serif]">
      <style>{`
        @keyframes loginFormEnter {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .login-form-enter {
          animation: loginFormEnter 280ms ease-out;
        }
        @media (prefers-reduced-motion: reduce) {
          .login-form-enter {
            animation: none;
          }
        }
      `}</style>
      {/* Glow de fundo iTech Cloud */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[680px] h-[480px] rounded-full blur-3xl opacity-35"
        style={{ background: 'radial-gradient(circle, rgba(255, 190, 11, 0.14) 0%, transparent 70%)' }}
      />

      <div className="w-full max-w-[400px] relative z-10">
        {/* Logotipo superior */}
        <div className="flex flex-col items-center mb-5 text-center">
          <Link to="/" className="inline-block transition-transform hover:scale-105" title="iTechCloud">
            <img
              src={itechCloudVerticalLogo}
              alt="iTechCloud"
              className="h-[135px] sm:h-[165px] w-auto object-contain"
            />
          </Link>
        </div>

        {/* Card Principal */}
        <div className="bg-[#111111] border border-white/[0.08] rounded-2xl p-6 sm:p-7 shadow-2xl shadow-black/80">
          {/* Alternância Entrar / Criar conta */}
          <div className="relative grid grid-cols-2 p-1 rounded-full bg-[#1a1a1a] border border-white/[0.06] mb-6">
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-[#FFBE0B] shadow-sm transition-transform duration-300 ease-in-out motion-reduce:transition-none"
              style={{ transform: mode === 'register' ? 'translateX(100%)' : 'translateX(0%)' }}
            />
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`relative z-10 py-2 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer ${
                mode === 'login' ? 'text-[#0a0a0a]' : 'text-gray-400 hover:text-white'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`relative z-10 py-2 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer ${
                mode === 'register' ? 'text-[#0a0a0a]' : 'text-gray-400 hover:text-white'
              }`}
            >
              Criar conta
            </button>
          </div>

          <form
            key={mode}
            onSubmit={mode === 'login' ? handleLogin : handleRegister}
            className="space-y-4 login-form-enter"
          >
            {error && (
              <div className="flex items-start gap-2.5 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-xl p-3">
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-400" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2.5 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                <span className="leading-relaxed">{successMsg}</span>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5 tracking-wide">
                  Nome da loja
                </label>
                <div className="relative">
                  <Store size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    type="text"
                    maxLength={120}
                    className="w-full h-11 bg-[#1a1a1a] border border-white/[0.08] rounded-xl pl-10 pr-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FFBE0B] focus:ring-1 focus:ring-[#FFBE0B] transition-all"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Ex.: iTech Celular e Informática"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5 tracking-wide">
                E-mail
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                <input
                  type={mode === 'register' ? 'email' : 'text'}
                  className="w-full h-11 bg-[#1a1a1a] border border-white/[0.08] rounded-xl pl-10 pr-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FFBE0B] focus:ring-1 focus:ring-[#FFBE0B] transition-all"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoFocus
                  placeholder="seu@email.com"
                  required
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-gray-300 tracking-wide">
                  Senha
                </label>
                {mode === 'login' && (
                  <Link
                    to="/recuperar-senha"
                    className="text-xs text-[#FFBE0B] hover:text-[#f5b400] transition-colors font-medium"
                  >
                    Esqueceu a senha?
                  </Link>
                )}
              </div>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="w-full h-11 bg-[#1a1a1a] border border-white/[0.08] rounded-xl pl-10 pr-10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FFBE0B] focus:ring-1 focus:ring-[#FFBE0B] transition-all"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1.5 tracking-wide">
                    Confirmar senha
                  </label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="w-full h-11 bg-[#1a1a1a] border border-white/[0.08] rounded-xl pl-10 pr-10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FFBE0B] focus:ring-1 focus:ring-[#FFBE0B] transition-all"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Ocultar confirmação' : 'Mostrar confirmação'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-gray-400 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-white/20 bg-[#1a1a1a] text-[#FFBE0B] focus:ring-[#FFBE0B]"
                  />
                  <span className="leading-relaxed">
                    Concordo com os termos de uso e com a{' '}
                    <Link to="/politica-privacidade" className="text-[#FFBE0B] hover:underline">
                      Política de Privacidade
                    </Link>
                    .
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 mt-2 px-4 rounded-full bg-[#FFBE0B] hover:bg-[#f5b400] text-[#0a0a0a] font-bold text-sm tracking-wide shadow-lg shadow-[#FFBE0B]/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#0a0a0a] border-t-transparent rounded-full animate-spin" />
                  <span>{mode === 'login' ? 'Entrando...' : 'Criando conta...'}</span>
                </>
              ) : (
                <span>{mode === 'login' ? 'Entrar' : 'Criar minha conta'}</span>
              )}
            </button>

            <div className="flex items-center gap-3 my-1">
              <div className="flex-1 h-px bg-white/[0.08]" />
              <span className="text-[11px] uppercase tracking-wider text-gray-500">ou</span>
              <div className="flex-1 h-px bg-white/[0.08]" />
            </div>

            <div className="w-full flex flex-col items-center">
              <div
                ref={googleButtonRef}
                style={{ clipPath: 'inset(1px round 9999px)', colorScheme: 'dark' }}
                className={`w-fit mx-auto flex justify-center min-h-[42px] rounded-full overflow-hidden focus-within:ring-2 focus-within:ring-[#FFBE0B] ${loading ? 'pointer-events-none opacity-50' : ''}`}
              />
              {!googleReady && (
                <p className="mt-2 text-xs text-gray-500">
                  Carregando login com Google...
                </p>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
