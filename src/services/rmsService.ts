import { apiClient } from './apiClient'
import type { RMSCalendarEntry } from '../types'

export type RmsPayload = {
  calendar: RMSCalendarEntry[]
  reservationsWithoutCategory: number
  generatedAt: string
}

export const rmsService = {
  async get(_refresh = false): Promise<RmsPayload> {
    const data = await apiClient.get<RmsPayload>('/api/rms')
    if (!Array.isArray(data.calendar) || !Number.isInteger(data.reservationsWithoutCategory)) throw new Error('Respuesta de RMS inválida.')
    return data
  },
}
