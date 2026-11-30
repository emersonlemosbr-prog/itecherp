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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.25)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="relative grid grid-cols-5 items-center h-16 max-w-md mx-auto px-1 divide-x divide-slate-200/60 dark:divide-white/[0.06]">
        {activeIndex >= 0 && (
          <div
            aria-hidden="true"
            className="absolute top-0 h-0.5 w-1/5 transition-transform duration-300 ease-out flex justify-center pointer-events-none"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          >
            <span className="w-8 h-full rounded-full bg-amber-600 dark:bg-[#FFBE0B]" />
          </div>
        )}

        {items.map((item) => {
          const Icon = item.icon
          if (item.isCenter) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.to)}
                aria-label="Nova Ordem de Serviço"
                aria-current={item.isActive ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center h-full gap-1 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBE0B]/60 focus-visible:ring-inset"
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-1.5 inset-y-2 rounded-lg border transition-colors pointer-events-none ${
                    item.isActive
                      ? 'bg-amber-500/15 border-amber-600/40 dark:bg-[#FFBE0B]/15 dark:border-[#FFBE0B]/35'
                      : 'bg-amber-500/10 border-amber-600/25 dark:bg-[#FFBE0B]/[0.07] dark:border-[#FFBE0B]/20'
                  }`}
                />
                <Icon
                  size={21}
                  strokeWidth={2.25}
                  className="relative text-amber-700 dark:text-[#FFBE0B]"
                />
                <span className={`relative text-[10px] leading-none text-amber-700 dark:text-[#FFBE0B] ${item.isActive ? 'font-bold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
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
              className={`relative flex flex-col items-center justify-center h-full gap-1 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBE0B]/60 focus-visible:ring-inset ${
                item.disabled
                  ? 'opacity-35 cursor-not-allowed text-slate-400 dark:text-zinc-600'
                  : item.isActive
                    ? 'text-amber-700 dark:text-[#FFBE0B]'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              <Icon
                size={20}
                strokeWidth={item.isActive ? 2.2 : 1.9}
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
