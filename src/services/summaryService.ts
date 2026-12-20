import { apiClient } from './apiClient'
import type { DailyPerformance, MonthlySummary, RateDay } from '../types'
export type SummaryPayload = { monthly: MonthlySummary[]; performance: DailyPerformance[]; rateDays: RateDay[]; generatedAt: string }
export const summaryService = {
  isConfigured: true,
  async get(): Promise<SummaryPayload> {
    const data = await apiClient.get<SummaryPayload>('/api/summary')
    if (!Array.isArray(data.monthly) || !Array.isArray(data.performance) || !Array.isArray(data.rateDays) || typeof data.generatedAt !== 'string') throw new Error('Respuesta de Resumen inválida.')
    return data
  },
}
