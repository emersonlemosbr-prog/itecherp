import { useState, useEffect } from 'react'

/**
 * Hook para atrasar a atualização de um valor (debounce)
 * Evita disparos excessivos de requisições a cada tecla digitada.
 *
 * @param {any} value - Valor original a ser atrasado (ex: string de busca)
 * @param {number} delay - Tempo em milissegundos (padrão: 300ms)
 * @returns {any} Valor com debounce aplicado
 */
export function useDebounce(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value)

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value)
    }, delay)

    return () => {
      clearTimeout(handler)
    }
  }, [value, delay])

  return debouncedValue
}

export default useDebounce
