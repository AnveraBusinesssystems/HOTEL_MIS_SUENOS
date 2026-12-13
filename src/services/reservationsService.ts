import type { Reservation } from '../types'
import { apiClient } from './apiClient'

export type ReservationsPayload = {
  reservations: Reservation[]
  generatedAt: string
  skipped: number
}

export const reservationsService = {
  isConfigured: true,
  async get(_refresh = false): Promise<ReservationsPayload> {
    const response = await fetch('/api/reservations', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(35000) })
    const envelope = await response.json()
    if (!response.ok || !envelope.ok || !envelope.data || !Array.isArray(envelope.data.reservations)) throw new Error(envelope.error?.message || 'Respuesta de Reservas inválida.')
    return envelope.data as ReservationsPayload
  },
  payment: (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string, category: 'Pago de reserva' | 'Anticipo de reserva' = 'Pago de reserva') =>
    apiClient.post<Reservation>('reservations.payment', { reservationKey, amount, method, paymentId, category }),
  update: (reservationKey: string, changes: Partial<Reservation>) => {
    const serializedChanges = Object.prototype.hasOwnProperty.call(changes, 'roomNumber')
      ? { ...changes, roomNumber: changes.roomNumber ?? null }
      : changes
    return apiClient.post<Reservation>('reservations.update', { reservationKey, changes: serializedChanges })
  },
}
