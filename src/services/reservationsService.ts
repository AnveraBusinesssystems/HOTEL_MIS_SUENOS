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
    const data = await apiClient.get<ReservationsPayload>('/api/reservations')
    if (!Array.isArray(data.reservations)) throw new Error('Respuesta de Reservas inválida.')
    return data
  },
  payment: (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string, category: 'Pago de reserva' | 'Anticipo de reserva' = 'Pago de reserva') =>
    apiClient.post<Reservation>('reservations.payment', { reservationKey, amount, method, paymentId, category }),
  refund: (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', refundId: string, reason: string, date: string, confirmed: boolean) =>
    apiClient.post<Reservation>('reservations.refund', { reservationKey, amount, method, refundId, reason, date, confirmed }),
  update: (reservationKey: string, changes: Partial<Reservation>) => {
    const serializedChanges = Object.prototype.hasOwnProperty.call(changes, 'roomNumber')
      ? { ...changes, roomNumber: changes.roomNumber ?? null }
      : changes
    return apiClient.post<Reservation>('reservations.update', { reservationKey, changes: serializedChanges })
  },
}
