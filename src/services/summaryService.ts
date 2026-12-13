import type { DailyPerformance, MonthlySummary, RateDay } from '../types'
export type SummaryPayload = { monthly: MonthlySummary[]; performance: DailyPerformance[]; rateDays: RateDay[]; generatedAt: string }
let accessKey = ''
export const summaryService = {
  isConfigured: true,
  setAccessKey(key: string) { accessKey = key },
  clearAccessKey() { accessKey = '' },
  async get(): Promise<SummaryPayload> {
    const response = await fetch('/api/summary', { cache: 'no-store', headers: accessKey ? {Authorization: 'Bearer ' + accessKey} : {}, signal: AbortSignal.timeout(35000) })
    const envelope = await response.json()
    if (!response.ok || !envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'Error al conectar Resumen.')
    const data = envelope.data as SummaryPayload
    if (!Array.isArray(data.monthly) || !Array.isArray(data.performance) || !Array.isArray(data.rateDays) || typeof data.generatedAt !== 'string') throw new Error('Respuesta de Resumen inválida.')
    return data
  },
}
