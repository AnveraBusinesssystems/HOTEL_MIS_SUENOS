import { apiClient } from './apiClient'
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
    const data = await apiClient.get<IndicatorsPayload>('/api/indicators', { includeMonthly })
    if (!Array.isArray(data.roomPerformance) || !Array.isArray(data.roomMonthly) || (includeMonthly && !Array.isArray(data.monthly))) throw new Error('Respuesta de Indicadores inválida.')
    return data
  },
}
