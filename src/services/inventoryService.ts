import { inventoryLegacyClient } from './inventoryLegacyClient'
import type { InventoryItem } from '../types'

export interface MaintenanceChecklistItem {
  area: string
  item: string
  intervalDays: number
  description: string
}

export interface InventoryPayload {
  items: InventoryItem[]
  maintenanceItems: MaintenanceChecklistItem[]
  purchaseRequestsAvailable: boolean
  generatedAt: string
}

export interface InventoryCountChange {
  product: string
  previous: number
  counted: number
}

export interface InventoryPurchaseItem {product:string; quantity:number; unit:string; total:number}

export interface InventoryPurchaseInput {
  items: InventoryPurchaseItem[]
  method: 'Efectivo' | 'Tarjeta' | 'Transferencia'
  description: string
  supplier?: string
  place?: string
}

export const inventoryService = {
  purchase: (input:InventoryPurchaseInput,purchaseId:string) =>
    inventoryLegacyClient.post<{purchaseId:string;duplicate:boolean;amount:number}>('inventory.purchase',{...input,purchaseId}),
  get: (refresh = false) => inventoryLegacyClient.post<InventoryPayload>('inventory.get', { refresh }),
  count: (changes: InventoryCountChange[], countId: string) =>
    inventoryLegacyClient.post<{ countId: string; changed: number }>('inventory.count', {changes,countId}),
}
