/**
 * Adapta uma data de OS ao formato exigido por input[type="date"] sem
 * interpretar datas de calendário como instantes sujeitos a fuso horário.
 */
export function normalizeServiceOrderDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10)
  }

  if (typeof value !== 'string') return ''

  const date = value.trim()
  const match = date.match(/^(\d{4}-\d{2}-\d{2})(?:$|[Tt\s])/) || date.match(/^(\d{4}-\d{2}-\d{2})$/)
  return match ? match[1] : ''
}
