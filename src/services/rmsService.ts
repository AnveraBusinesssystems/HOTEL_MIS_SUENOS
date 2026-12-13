import type { RMSCalendarEntry } from '../types'

export type RmsPayload = {
  calendar: RMSCalendarEntry[]
  reservationsWithoutCategory: number
  generatedAt: string
}

export const rmsService = {
  async get(_refresh = false): Promise<RmsPayload> {
    const response = await fetch('/api/rms', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(35000) })
    const envelope = await response.json()
    if (!response.ok || !envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'No se pudo cargar RMS.')
    const data = envelope.data as RmsPayload
    if (!Array.isArray(data.calendar) || !Number.isInteger(data.reservationsWithoutCategory)) throw new Error('Respuesta de RMS inválida.')
    return data
  },
}
