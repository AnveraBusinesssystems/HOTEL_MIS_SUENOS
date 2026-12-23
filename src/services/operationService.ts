import type { Reservation, DailyOperationMetric, CleaningHistory, OperationDay, OperationTask, RoomState } from '../types'
import { apiClient } from './apiClient'

export type OperationPayload = {
  roomStates: RoomState[]
  operationTasks: OperationTask[]
  operationDays: OperationDay[]
  cleaningHistory: CleaningHistory[]
  dailyOperation: DailyOperationMetric[]
  reservations: Reservation[]
  generatedAt: string
}

export type OperationEvent = {
  roomNumber: string
  actionType: 'Limpieza solicitada' | 'Marcar sucia' | 'Marcar limpia' | 'Incidencia reportada' | 'Incidencia resuelta'
  worker: string
  work?: string
  note?: string
  issueId?: string
  eventId: string
}

export const operationService = {
  get: (refresh = false) => apiClient.get<OperationPayload>('/api/operation', { refresh }),
  recordEvent: (event: OperationEvent) => apiClient.post<{ eventId: string; recorded: boolean; duplicate: boolean }>('operation.event', event),
}
