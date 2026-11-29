import React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Home, ClipboardList, Plus, ShoppingCart, Settings } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export default function MobileSpotlightNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const path = location.pathname

  const items = [
    {
      id: 'home',
      label: 'Início',
      to: '/dashboard',
      icon: Home,
      isActive: path === '/dashboard' || path === '/',
    },
    {
      id: 'orders',
      label: 'Ordens',
      to: '/ordens',
      icon: ClipboardList,
      isActive: path.startsWith('/ordens') && path !== '/ordens/nova',
    },
    {
      id: 'new-order',
      label: 'Nova OS',
      to: '/ordens/nova',
      icon: Plus,
      isCenter: true,
      isActive: path === '/ordens/nova',
    },
    {
      id: 'sales',
      label: 'Vendas',
      to: '/vendas',
      icon: ShoppingCart,
      isActive: path.startsWith('/vendas'),
    },
    {
      id: 'settings',
      label: 'Config.',
      to: '/configuracoes',
      icon: Settings,
      disabled: !isAdmin,
      isActive: path.startsWith('/configuracoes'),
    },
  ]

  const activeIndex = items.findIndex((item) => item.isActive)

  return (
    <nav
      aria-label="Navegação rápida mobile"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.25)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="relative grid grid-cols-5 items-center h-16 max-w-md mx-auto px-1">
        {activeIndex >= 0 && !items[activeIndex].isCenter && (
          <div
            aria-hidden="true"
            className="absolute top-0 h-0.5 w-1/5 transition-transform duration-300 ease-out flex justify-center pointer-events-none"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          >
            <span className="w-8 h-full rounded-full bg-[#FFBE0B] shadow-[0_0_12px_#FFBE0B]" />
          </div>
        )}

        {items.map((item) => {
          const Icon = item.icon
          if (item.isCenter) {
            return (
              <div key={item.id} className="flex flex-col items-center justify-center -mt-4">
                <button
                  type="button"
                  onClick={() => navigate(item.to)}
                  aria-label="Nova Ordem de Serviço"
                  className="h-12 w-12 rounded-full bg-[#FFBE0B] text-black flex items-center justify-center shadow-[0_4px_16px_rgba(255,190,11,0.45)] active:scale-95 transition-transform duration-200 focus:outline-none focus:ring-2 focus:ring-[#FFBE0B]/60"
                >
                  <Icon size={24} strokeWidth={2.5} />
                </button>
                <span className="text-[10px] font-bold text-[#FFBE0B] mt-0.5 leading-none">
                  {item.label}
                </span>
              </div>
            )
          }

          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => !item.disabled && navigate(item.to)}
              aria-label={item.label}
              aria-current={item.isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center h-full gap-1 transition-all duration-300 focus:outline-none ${
                item.disabled
                  ? 'opacity-35 cursor-not-allowed text-slate-400 dark:text-zinc-600'
                  : item.isActive
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              {item.isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 top-1 bottom-1 rounded-xl bg-[#FFBE0B]/10 pointer-events-none"
                />
              )}
              <Icon
                size={20}
                className={`transition-transform duration-300 ${
                  item.isActive ? 'text-[#FFBE0B] scale-110' : ''
                }`}
              />
              <span className={`text-[10px] leading-none ${item.isActive ? 'font-bold' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
