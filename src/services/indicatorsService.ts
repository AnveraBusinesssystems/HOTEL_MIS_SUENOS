import type { MonthlySummary, RoomMonthlyPerformance, RoomPerformance } from '../types'

export type IndicatorsPayload = {
  roomPerformance: RoomPerformance[]
  roomMonthly: RoomMonthlyPerformance[]
  monthly?: MonthlySummary[]
  generatedAt: string
}

export const indicatorsService = {
  isConfigured: true,
  async get(includeMonthly = false): Promise<IndicatorsPayload> {
    const response = await fetch('/api/indicators?includeMonthly=' + String(includeMonthly), { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(35000) })
    const envelope = await response.json()
    if (!response.ok || !envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'No se pudieron cargar Indicadores.')
    const data = envelope.data as IndicatorsPayload
    if (!Array.isArray(data.roomPerformance) || !Array.isArray(data.roomMonthly) || (includeMonthly && !Array.isArray(data.monthly))) throw new Error('Respuesta de Indicadores inválida.')
    return data
  },
}
