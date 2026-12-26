import { useEffect, useRef, useState } from 'react'
import {
  Bell, CalendarDays, DollarSign, Gauge, LayoutDashboard, Menu,
  PackageOpen, ReceiptText, RefreshCw, Settings, Users, WalletCards, X,
} from 'lucide-react'
import { IndicatorsView, SummaryView } from './components/DashboardViews'
import { CashView } from './components/CashView'
import { CashflowView } from './components/CashflowView'
import { OperationsView } from './components/OperationsView'
import { RatesView } from './components/RatesView'
import { ReservationsView } from './components/ReservationsView'
import { SettingsView } from './components/SettingsView'
import { StaffView } from './components/StaffView'
import { InventoryView } from './components/InventoryView'
import { hotelService } from './services/hotelService'
import { apiClient } from './services/apiClient'
import { staffBackend } from './services/staffIntegration'
import type { StaffPersistence } from './services/staffIntegration'
import type { DashboardData, Role } from './types'

type ActivePage = 'Resumen' | 'Indicadores' | 'RMS / Tarifas' | 'Reservas' | 'Operación diaria' | 'Caja' | 'Inventario' | 'Personal' | 'Configuración'
type SessionUser = { id: string; name: string; role: Role }

const AUTH_STORAGE_KEY = 'hms_demo_auth'
const LAST_ACTIVITY_STORAGE_KEY = 'hms_last_activity'
const INACTIVITY_LIMIT_MS = 5 * 60 * 1000

const hasRecentActivity = (): boolean => {
  if (localStorage.getItem(AUTH_STORAGE_KEY) !== 'true') return false
  const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY))
  if (lastActivity && Date.now() - lastActivity >= INACTIVITY_LIMIT_MS) {
    localStorage.removeItem(AUTH_STORAGE_KEY)
    localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY)
    return false
  }
  return true
}

const menu = [
  ['Resumen', LayoutDashboard, true],
  ['Indicadores', Gauge, true],
  ['RMS / Tarifas', DollarSign, true],
  ['Reservas', CalendarDays, true],
  ['Operación diaria', ReceiptText, true],
  ['Caja', WalletCards, true],
  ['Inventario', PackageOpen, true],
  ['Personal', Users, true],
  ['Configuración', Settings, true],
] as const

const allPages = menu.map(([label]) => label) as ActivePage[]
const managementPages = allPages.filter(page => page !== 'Configuración')
const receptionPages: ActivePage[] = ['Reservas', 'Operación diaria', 'Caja', 'Inventario', 'Personal']
const staffPages: ActivePage[] = ['Operación diaria', 'Personal']
const pagesByRole: Record<Role, ActivePage[]> = {
  'Dueño': allPages,
  'Gerencia': managementPages,
  'Administración': managementPages,
  'Recepción': receptionPages,
  'Limpieza': staffPages,
  'Cocina': ['Operación diaria', 'Inventario', 'Personal'],
  'Alberca': staffPages,
}

function App() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [active, setActive] = useState<ActivePage>('Resumen')
  const [cashflowPeriod, setCashflowPeriod] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [summaryConnection, setSummaryConnection] = useState<'checking' | 'connected' | 'failed' | 'disabled'>('checking')
  const [summaryError, setSummaryError] = useState('')
  const [indicatorsLoaded, setIndicatorsLoaded] = useState(false)
  const [indicatorsLoading, setIndicatorsLoading] = useState(false)
  const [indicatorsError, setIndicatorsError] = useState('')
  const [inventoryLoaded, setInventoryLoaded] = useState(false)
  const [inventoryReady, setInventoryReady] = useState(false)
  const [inventoryLoading, setInventoryLoading] = useState(false)
  const [cashLoaded, setCashLoaded] = useState(false)
  const [cashReady, setCashReady] = useState(false)
  const [cashError, setCashError] = useState('')
  const [cashLoading, setCashLoading] = useState(false)
  const [operationLoaded, setOperationLoaded] = useState(false)
  const [operationReady, setOperationReady] = useState(false)
  const [operationLoading, setOperationLoading] = useState(false)
  const [operationError, setOperationError] = useState('')
  const [rmsLoaded, setRmsLoaded] = useState(false)
  const [rmsLoading, setRmsLoading] = useState(false)
  const [rmsError, setRmsError] = useState('')
  const [rmsUnresolved, setRmsUnresolved] = useState(0)
  const [reservationsLoaded, setReservationsLoaded] = useState(false)
  const [reservationsLoading, setReservationsLoading] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [selectedRecommendationId, setSelectedRecommendationId] = useState<string>()
  const [cashPurchaseRequestId, setCashPurchaseRequestId] = useState<string>()
  const [toast, setToast] = useState('')
  const syncLock = useRef(false)
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [syncMessage, setSyncMessage] = useState('')
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null)
  const [sessionChecking, setSessionChecking] = useState(hasRecentActivity)
  const role = sessionUser?.role ?? 'Dueño'
  const canViewCashflow = sessionUser?.role === 'Dueño'
  useEffect(() => {
    if (!hasRecentActivity()) { setSessionChecking(false); return }
    let mounted = true
    void apiClient.session().then(principal => {
      if (!mounted) return
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now()))
      setSessionUser(principal)
    }).catch(() => {
      if (!mounted) return
      localStorage.removeItem(AUTH_STORAGE_KEY)
      localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY)
    }).finally(() => { if (mounted) setSessionChecking(false) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    if (!sessionUser) return
    let mounted = true
    void apiClient.get<{lastSync: string | null}>('/api/reservation-sync').then(r => { if (mounted) setLastSync(r.lastSync ?? null) }).catch(() => {})
    return () => { mounted = false }
  }, [sessionUser])

  const load = async () => {
    setLoading(true)
    setSummaryConnection(hotelService.isConfigured ? 'checking' : 'disabled')
    const { dashboard: next, connected, error } = await hotelService.getDashboardWithStatus()
    setSummaryConnection(connected ? 'connected' : hotelService.isConfigured ? 'failed' : 'disabled')
    setSummaryError(error || '')
    if (!connected && error?.includes('Sesión no válida')) { localStorage.removeItem(AUTH_STORAGE_KEY); localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY); setData(null); setSessionUser(null); setLoading(false); return false }
    setData(current => current ? {
      ...next,
      roomPerformance: current.roomPerformance,
      roomMonthly: current.roomMonthly,
      rmsCalendar: current.rmsCalendar,
      roomStates: current.roomStates,
      operationTasks: current.operationTasks,
      operationDays: current.operationDays,
      cleaningHistory: current.cleaningHistory,
      dailyOperation: current.dailyOperation,
      tours: current.tours,
      cashMovements: current.cashMovements,
      cashDays: current.cashDays,
      inventory: current.inventory,
      purchaseRequests: current.purchaseRequests,
      reservations: current.reservations,
    } : next)
    setLoading(false)
    return connected
  }

  const loadInventory = async (refresh = false) => {
    if (!hotelService.canReadPrivate || inventoryLoading) return false
    setInventoryLoading(true)
    try {
      const result = await hotelService.getInventory(refresh)
      setData(current => current ? { ...current, inventory: result.items } : current)
      setInventoryLoaded(true)
      setInventoryReady(true)
      return true
    } catch (error) {
      console.warn('No se pudo cargar Inventory.', error)
      setInventoryLoaded(true)
      setInventoryReady(false)
      return false
    } finally {
      setInventoryLoading(false)
    }
  }

  const recordInventoryPurchase = async (
    input: Parameters<typeof hotelService.purchaseInventory>[0],
    purchaseId: string,
  ) => {
    await hotelService.purchaseInventory(input,purchaseId)
    // La escritura está confirmada; errores de recarga no deben causar
    // un segundo intento con un nuevo ID de compra.
    try {
      const [inv,cash] = await Promise.all([
        hotelService.getInventory(true),hotelService.getCash(true),
      ])
      setData(current => current ? {...current,inventory:inv.items,...cash} : current)
    } catch(error) {
      console.warn('Compra registrada; error al refrescar datos.',error)
      setInventoryLoaded(false)
      setCashLoaded(false)
      setToast('Compra registrada; actualiza la pantalla para ver los nuevos saldos')
    }
    setOperationLoaded(false)
    return true
  }

  const saveInventoryCount = async (
    changes: Parameters<typeof hotelService.saveInventoryCount>[0],
    countId: string,
  ) => {
    await hotelService.saveInventoryCount(changes,countId)
    const result = await hotelService.getInventory(true)
    setData(current => current ? {...current,inventory:result.items} : current)
    return true
  }

  const loadCash = async (refresh = false) => {
    if (!hotelService.cashCanRead || cashLoading) return false
    setCashLoading(true)
    setCashError('')
    try {
      const payload = await hotelService.getCash(refresh)
      setData(current => current ? { ...current, ...payload } : current)
      setCashLoaded(true)
      setCashReady(true)
      return true
    } catch (error) {
      console.warn('No fue posible cargar Caja.', error)
      setCashError(error instanceof Error ? error.message : 'No se pudo consultar HMS_IW.')
      setCashLoaded(true) // Intentado: evita reintentos infinitos desde useEffect
      setCashReady(false)
      return false
    } finally {
      setCashLoading(false)
    }
  }

  const reloadCashAfterWrite = async () => {
    // A successful mutation is final even if the independent read fails.
    // Never encourage the operator to register the same expense again.
    try {
      const payload = await hotelService.getCash(true)
      setData(current => current ? { ...current, ...payload } : current)
      setCashLoaded(true)
      setCashReady(true)
      setCashError('')
    } catch (error) {
      setCashReady(false)
      setCashLoaded(true)
      setCashError('El cambio fue guardado, pero no se pudo actualizar la lista. Usa Reintentar consulta; no registres el movimiento de nuevo.')
      console.warn('Caja: escritura confirmada, lectura posterior no disponible.', error)
    }
  }

  const createCashMovement = async (movement: Parameters<typeof hotelService.createCashMovement>[0], movementId: string) => {
    await hotelService.createCashMovement(movement, movementId)
    await reloadCashAfterWrite()
    setOperationLoaded(false)
    return true
  }

  const annulCashMovement = async (movementId: string, reason: string) => {
    const result = await hotelService.annulCashMovement(movementId, reason)
    const saved = result.reservation
    if (saved) setData(current => current ? { ...current, reservations: current.reservations.map(row => row.subReservationId === saved.subReservationId ? saved : row) } : current)
    await reloadCashAfterWrite()
    setOperationLoaded(false)
    return true
  }

  const saveCashDay = async (date: string, fields: { openingCash?: number; countedCash?: number }) => {
    await hotelService.saveCashDay(date, fields)
    await reloadCashAfterWrite()
    return true
  }

  const closeCashDay = async (date: string, note: string, acceptDifference: boolean) => {
    await hotelService.closeCashDay(date, note, acceptDifference)
    await reloadCashAfterWrite()
    return true
  }

  const payFromCash = async (
    reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia',
    paymentId: string, category: 'Pago de reserva' | 'Anticipo de reserva',
  ) => {
    const saved = await hotelService.recordReservationPayment(reservationKey, amount, method, paymentId, category)
    setData(current => current ? { ...current, reservations: current.reservations.map(row => row.subReservationId === reservationKey ? saved : row) } : current)
    await reloadCashAfterWrite()
    setOperationLoaded(false)
    return true
  }

  const refundFromCash = async (...args: Parameters<typeof hotelService.refundReservation>) => {
    const saved = await hotelService.refundReservation(...args)
    setData(current => current ? { ...current, reservations: current.reservations.map(row => row.subReservationId === saved.subReservationId ? saved : row) } : current)
    await reloadCashAfterWrite()
    setOperationLoaded(false)
    return true
  }

  const recordTourPayment = async (
    tourId: string, kind: Parameters<typeof hotelService.recordTourPayment>[1],
    amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', eventId: string,
  ) => {
    await hotelService.recordTourPayment(tourId, kind, amount, method, eventId)
    const [operation, cash] = await Promise.all([
      hotelService.getOperation(true),hotelService.getCash(true),
    ])
    setData(current => current ? { ...current, ...operation, ...cash } : current)
    return true
  }

  const updateTourStatus = async (
    tourId: string, status: Parameters<typeof hotelService.updateTourStatus>[1],
  ) => {
    await hotelService.updateTourStatus(tourId,status)
    const operation = await hotelService.getOperation(true)
    setData(current => current ? { ...current, ...operation } : current)
    return true
  }

  const loadOperation = async (refresh = false) => {
    if (!hotelService.operationCanRead || operationLoading) return false
    setOperationLoading(true)
    setOperationError('')
    try {
      const operation = await hotelService.getOperation(refresh)
      setData(current => current ? { ...current, ...operation } : current)
      void loadCash(refresh)
      setOperationLoaded(true)
      setOperationReady(true)
      return true
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : 'No se pudo leer HMS_IW.')
      console.warn('No fue posible cargar Operación diaria.', error)
      setOperationLoaded(true)
      setOperationReady(false)
      return false
    } finally {
      setOperationLoading(false)
    }
  }

  const recordOperationEvent = async (event: Parameters<typeof hotelService.recordOperationEvent>[0]) => {
    if (!hotelService.operationCanWrite) {
      setToast('La escritura requiere una sesión verificada')
      return false
    }
    try {
      const result = await hotelService.recordOperationEvent(event)
      if (!result.recorded) throw new Error('HMS_IW no confirmó el evento')
    } catch (error) {
      console.warn('Escritura operativa no confirmada.', error)
      setToast(error instanceof Error ? error.message : 'El evento no fue confirmado en el servidor')
      return false
    }
    try {
      const payload = await hotelService.getOperation(true)
      setData(current => current ? { ...current, ...payload } : current)
      setOperationReady(true)
      setOperationLoaded(true)
      setOperationError('')
    } catch (error) {
      setOperationReady(false)
      setOperationError('El evento se guardó; actualiza para consultar el estado reciente.')
      console.warn('Evento guardado, pero falló la lectura posterior.', error)
      setToast('Evento guardado; actualiza Operación para ver el estado reciente')
    }
    return true
  }

  const loadRms = async (refresh = false) => {
    if (rmsLoading) return false
    setRmsLoading(true)
    setRmsError('')
    try {
      const payload = await hotelService.getRms(refresh)
      setData(current => current ? { ...current, rmsCalendar: payload.calendar } : current)
      setRmsUnresolved(payload.reservationsWithoutCategory)
      setRmsLoaded(true)
      return true
    } catch (error) {
      setRmsError(error instanceof Error ? error.message : 'No se pudo cargar RMS.')
      setRmsLoaded(true)
      console.warn('No fue posible cargar RMS; se conservan los datos actuales.', error)
      return false
    } finally {
      setRmsLoading(false)
    }
  }

  const loadReservations = async (refresh = false) => {
    if (reservationsLoading) return false
    setReservationsLoading(true)
    try {
      const payload = await hotelService.getReservations(refresh)
      setData(current => current ? { ...current, ...payload } : current)
      setReservationsLoaded(true)
      return true
    } catch (error) {
      console.warn('No fue posible cargar Reservas; se conservan los datos actuales.', error)
      setReservationsLoaded(true)
      return false
    } finally {
      setReservationsLoading(false)
    }
  }

  const loadIndicators = async (includeMonthly = false) => {
    if (indicatorsLoading) return false
    setIndicatorsLoading(true)
    setIndicatorsError('')
    try {
      const indicators = await hotelService.getIndicators(includeMonthly)
      setData(current => current ? {
        ...current,
        ...indicators,
        monthly: indicators.monthly ?? current.monthly,
      } : current)
      setIndicatorsLoaded(true)
      return true
    } catch (error) {
      setIndicatorsError(error instanceof Error ? error.message : 'No se pudieron cargar Indicadores.')
      console.warn('No fue posible cargar Indicadores; se conservan los datos actuales.', error)
      setIndicatorsLoaded(true)
      return false
    } finally {
      setIndicatorsLoading(false)
    }
  }

  useEffect(() => {
    if (sessionUser) void load()
  }, [sessionUser])
  useEffect(() => {
    if ((active === 'Inventario' || active === 'Caja') && data && !inventoryLoaded && !inventoryLoading) {
      void loadInventory()
    }
  }, [active, data, inventoryLoaded, inventoryLoading])
  useEffect(() => {
    if (active === 'Caja' && data && !cashLoaded && !cashLoading) {
      void loadCash()
    }
  }, [active, data, cashLoaded, cashLoading])
  useEffect(() => {
    if (active === 'Indicadores' && data && !indicatorsLoaded && !indicatorsLoading) {
      void loadIndicators(data.monthly.length === 0)
    }
  }, [active, data, indicatorsLoaded, indicatorsLoading])
  useEffect(() => {
    if (active === 'RMS / Tarifas' && data && !rmsLoaded && !rmsLoading) {
      void loadRms()
    }
  }, [active, data, rmsLoaded, rmsLoading])
  useEffect(() => {
    if (active === 'Operación diaria' && data && !operationLoaded && !operationLoading) {
      void loadOperation()
    }
  }, [active, data, operationLoaded, operationLoading])
  useEffect(() => {
    if ((active === 'Reservas' || active === 'Caja') && data && !reservationsLoaded && !reservationsLoading) {
      void loadReservations()
    }
  }, [active, data, reservationsLoaded, reservationsLoading])
  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 2800)
    return () => window.clearTimeout(timeout)
  }, [toast])
  useEffect(() => {
    if (!pagesByRole[role].includes(active)) setActive(pagesByRole[role][0])
  }, [active, role])
  useEffect(() => {
    if (!mobileNavOpen) return
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && setMobileNavOpen(false)
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileNavOpen])
  useEffect(() => {
    if (!sessionUser) return

    let timeoutId: number
    let lastStorageWrite = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) || Date.now()
    const expireSession = () => {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY)
      setNotificationsOpen(false)
      setCashflowPeriod(null)
      setMobileNavOpen(false)
      setData(null)
      setIndicatorsLoaded(false)
      setReservationsLoaded(false)
      setRmsLoaded(false)
      setOperationLoaded(false)
      setCashLoaded(false)
      setCashReady(false)
      setOperationReady(false)
      void apiClient.logout().catch(() => {})
      setSessionUser(null)
    }
    const scheduleExpiration = (lastActivity: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(expireSession, Math.max(0, INACTIVITY_LIMIT_MS - (Date.now() - lastActivity)))
    }
    const registerActivity = () => {
      const now = Date.now()
      if (now - lastStorageWrite >= 10_000) {
        localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now))
        lastStorageWrite = now
      }
      scheduleExpiration(now)
    }
    const checkAfterVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) || lastStorageWrite
      if (Date.now() - lastActivity >= INACTIVITY_LIMIT_MS) expireSession()
      else registerActivity()
    }
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart']
    activityEvents.forEach(eventName => window.addEventListener(eventName, registerActivity, { passive: true }))
    document.addEventListener('visibilitychange', checkAfterVisibilityChange)
    scheduleExpiration(lastStorageWrite)

    return () => {
      window.clearTimeout(timeoutId)
      activityEvents.forEach(eventName => window.removeEventListener(eventName, registerActivity))
      document.removeEventListener('visibilitychange', checkAfterVisibilityChange)
    }
  }, [sessionUser])

  const openRms = (recommendationId?: string) => {
    setSelectedRecommendationId(recommendationId)
    setActive('RMS / Tarifas')
  }

  const updateReservations = (updater: (rows: DashboardData['reservations']) => DashboardData['reservations']) => {
    setData(current => current ? { ...current, reservations: updater(current.reservations) } : current)
  }
  const persistReservation = async (reservationKey: string, changes: Partial<DashboardData['reservations'][number]>) => {
    const saved = await hotelService.updateReservation(reservationKey, changes)
    setData(current => current ? { ...current, reservations: current.reservations.map(row => row.subReservationId === saved.subReservationId ? saved : row) } : current)
    setOperationLoaded(false)
    setOperationReady(false)
    return saved
  }
  const persistPayment = async (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string) => {
    const saved = await hotelService.recordReservationPayment(reservationKey, amount, method, paymentId)
    setCashLoaded(false)
    setOperationLoaded(false)
    return saved
  }
  const updateRooms = (updater: (rows: DashboardData['roomStates']) => DashboardData['roomStates']) => {
    setData(current => current ? { ...current, roomStates: updater(current.roomStates) } : current)
  }
  const updateTasks = (updater: (rows: DashboardData['operationTasks']) => DashboardData['operationTasks']) => {
    setData(current => current ? { ...current, operationTasks: updater(current.operationTasks) } : current)
  }
  const updateOperationDays = (updater: (rows: DashboardData['operationDays']) => DashboardData['operationDays']) => {
    setData(current => current ? { ...current, operationDays: updater(current.operationDays) } : current)
  }
  const updateTours = (updater: (rows: DashboardData['tours']) => DashboardData['tours']) => {
    setData(current => current ? { ...current, tours: updater(current.tours) } : current)
  }
  const updateCashMovements = (updater: (rows: DashboardData['cashMovements']) => DashboardData['cashMovements']) => {
    setData(current => current ? { ...current, cashMovements: updater(current.cashMovements) } : current)
  }
  const updateCashDays = (updater: (rows: DashboardData['cashDays']) => DashboardData['cashDays']) => {
    setData(current => current ? { ...current, cashDays: updater(current.cashDays) } : current)
  }
  const updateInventory = (updater: (rows: DashboardData['inventory']) => DashboardData['inventory']) => {
    setData(current => current ? { ...current, inventory: updater(current.inventory) } : current)
  }
  const updatePurchaseRequests = (updater: (rows: DashboardData['purchaseRequests']) => DashboardData['purchaseRequests']) => {
    setData(current => current ? { ...current, purchaseRequests: updater(current.purchaseRequests) } : current)
  }
  const openPurchaseRequestInCash = (requestId: string) => {
    setCashPurchaseRequestId(requestId)
    setActive('Caja')
  }
  // The current browser login is a demo, not a server-verified owner identity.
  // Do not enable live writes until authenticated login is implemented.
  const staffMode: StaffPersistence['mode'] = 'preview'
  const staffPersistence: StaffPersistence = {
    mode: staffMode,
    load: async (start, end, refresh = false) => {
      const snapshot = await staffBackend.load(start, end, refresh)
      const combine = <T,>(original: T[], incoming: T[], key: (row: T) => string, date: (row: T) => string): T[] => {
        const outside = original.filter(row => date(row) < start || date(row) > end)
        const all = [...outside, ...incoming]
        return [...new Map(all.map(row => [key(row), row])).values()]
      }
      setData(current => current ? {
        ...current,
        staff: snapshot.staff,
        staffSchedules: combine(current.staffSchedules, snapshot.staffSchedules, row => row.employeeId + ':' + row.date, row => row.date),
        staffTimeEntries: combine(current.staffTimeEntries, snapshot.staffTimeEntries, row => row.id, row => row.date),
        staffRequests: combine(current.staffRequests.filter(row => row.status !== 'Pendiente'), snapshot.staffRequests, row => row.id, row => row.requestedDate),
        userAccounts: snapshot.userAccounts,
      } : current)
    },
    saveEmployee: staffBackend.saveEmployee,
    changeStatus: staffBackend.changeStatus,
    saveSchedules: staffBackend.saveSchedules,
    deleteSchedule: staffBackend.deleteSchedule,
    createRequest: staffBackend.createRequest,
    reviewRequest: staffBackend.reviewRequest,
    punch: staffBackend.punch,
  }

  const updateStaffSchedules = (updater: (rows: DashboardData['staffSchedules']) => DashboardData['staffSchedules']) => {
    setData(current => current ? { ...current, staffSchedules: updater(current.staffSchedules) } : current)
  }
  const updateStaffTimeEntries = (updater: (rows: DashboardData['staffTimeEntries']) => DashboardData['staffTimeEntries']) => {
    setData(current => current ? { ...current, staffTimeEntries: updater(current.staffTimeEntries) } : current)
  }
  const updateStaffRequests = (updater: (rows: DashboardData['staffRequests']) => DashboardData['staffRequests']) => {
    setData(current => current ? { ...current, staffRequests: updater(current.staffRequests) } : current)
  }
  const updateStaff = (updater: (rows: DashboardData['staff']) => DashboardData['staff']) => {
    setData(current => current ? { ...current, staff: updater(current.staff) } : current)
  }
  const updateUserAccounts = (updater: (rows: DashboardData['userAccounts']) => DashboardData['userAccounts']) => {
    setData(current => current ? { ...current, userAccounts: updater(current.userAccounts) } : current)
  }

  if (sessionChecking) return <div className="system-loading"><span>HOTEL MIS SUEÑOS</span><small>Verificando sesión…</small></div>
  if (!sessionUser) return <LoginScreen onLogin={principal => { localStorage.setItem(AUTH_STORAGE_KEY, 'true'); localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now())); setSessionUser(principal) }}/>
  if (loading || !data) return <div className="system-loading"><span>HOTEL MIS SUEÑOS</span><small>Preparando análisis RMS…</small></div>

  const signOut = () => { setCashflowPeriod(null); void apiClient.logout().catch(() => {}); localStorage.removeItem(AUTH_STORAGE_KEY); localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY); setData(null); setIndicatorsLoaded(false); setReservationsLoaded(false); setRmsLoaded(false); setOperationLoaded(false); setCashLoaded(false); setCashReady(false); setOperationReady(false); setInventoryLoaded(false); setInventoryReady(false); setSessionUser(null); setMobileNavOpen(false) }

  const syncDatabase = async () => {
    if (syncLock.current) return
    syncLock.current = true
    setSyncing(true)
    setSyncMessage('Consultando Cloudbeds y comprobando reservas…')
    try {
      const result = await apiClient.syncReservations()
      setLastSync(result.lastSync)
      setSyncMessage(result.stats?.conflicts ? 'Actualización terminada con reservas pendientes de revisión.' : 'Actualización completada.')
      setReservationsLoaded(false)
      setRmsLoaded(false)
      setIndicatorsLoaded(false)
      const ok = await load()
      setToast(ok ? 'Sincronización terminada' : 'Sincronización guardada; no se pudo recargar Resumen')
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : 'Error de sincronización')
    } finally {
      syncLock.current = false
      setSyncing(false)
    }
  }

  const refreshActivePage = async () => {
    if (active === 'Inventario' && hotelService.canReadPrivate) {
      const ok = await loadInventory(true)
      setToast(ok ? 'Inventario actualizado' : 'Error al leer Inventory')
      return
    }
    if (active === 'Caja' && hotelService.cashCanRead) {
      const [updated, bookingsUpdated] = await Promise.all([loadCash(true),loadReservations(true)])
      setToast(updated && bookingsUpdated ? 'Caja actualizada' : 'No se pudo actualizar Caja')
      return
    }
    if (active === 'Operación diaria' && hotelService.operationCanRead) {
      const updated = await loadOperation(true)
      setToast(updated ? 'Operación diaria actualizada' : 'No se pudo actualizar Operación diaria')
      return
    }
    if (active === 'RMS / Tarifas') {
      const updated = await loadRms(true)
      setToast(updated ? 'Calendario RMS actualizado' : 'No se pudo actualizar RMS')
      return
    }
    if (active === 'Indicadores') {
      const updated = await loadIndicators(true)
      setToast(updated ? 'Indicadores actualizados' : 'No se pudieron actualizar los indicadores')
      return
    }
    if (active === 'Reservas') {
      const updated = await loadReservations(true)
      setToast(updated ? 'Reservas actualizadas' : 'No se pudieron actualizar las reservas')
      return
    }
    if (!hotelService.isConfigured) {
      setToast('Resumen no habilitado')
      return
    }
    const connected = await load()
    setToast(connected ? 'Resumen actualizado' : 'No se pudo conectar a Google Sheets')
  }

  return <div className={`app-shell ${collapsed ? 'collapsed' : ''} ${mobileNavOpen ? 'mobile-nav-open' : ''}`}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">MS</div><div className="brand-copy"><strong>MIS SUEÑOS</strong><span>HOLBOX · RMS</span><small className="build-tag">BUILD 1.17.0</small></div><button className="mobile-nav-close" onClick={() => setMobileNavOpen(false)} aria-label="Cerrar menú"><X size={20}/></button></div>
      <button className="collapse-btn" onClick={() => setCollapsed(value => !value)} aria-label="Contraer navegación"><Menu size={18}/></button>
      <nav>{menu.filter(([label]) => pagesByRole[role].includes(label)).map(([label, Icon, enabled]) => <button key={label} disabled={!enabled} className={active === label ? 'active' : ''} onClick={() => { if (enabled) { setCashflowPeriod(null); setActive(label as ActivePage); setMobileNavOpen(false) } }}><Icon size={18}/><span>{label}</span>{!enabled && <em>PRÓX.</em>}</button>)}</nav>
      <div className="property-meta"><span>PROPIEDAD</span><strong>17 habitaciones</strong><small>Isla Holbox · Q. Roo</small></div>
      <div className="mobile-nav-footer"><span>Sesión de</span><strong>{sessionUser.name}</strong><small>{role}</small><button onClick={signOut}>Cerrar sesión</button></div>
    </aside>
    <button className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)} aria-label="Cerrar menú"/>

    <main className="main">
      <header className="topbar">
        <div className="topbar-leading"><button className="mobile-menu-button" onClick={() => setMobileNavOpen(true)} aria-label="Abrir menú" aria-expanded={mobileNavOpen}><Menu size={20}/></button><strong className="topbar-title">Panel interno · RMS</strong><strong className="mobile-page-title">{active}</strong></div>
        <div className="topbar-right">
          <span className="updated">{summaryConnection === 'connected' ? `Resumen conectado · ${new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(new Date(data.generatedAt))}` : summaryConnection === 'checking' ? 'Consultando Google Sheets…' : summaryConnection === 'failed' ? 'No se pudo conectar · Reintenta' : 'Resumen no conectado'}</span>
          <button className="icon-button" onClick={() => void refreshActivePage()} disabled={loading || indicatorsLoading || reservationsLoading || rmsLoading || operationLoading || cashLoading || inventoryLoading} title="Actualizar datos"><RefreshCw size={16}/></button>
          {pagesByRole[role].includes('RMS / Tarifas') && <div className="notification-wrap"><button className="icon-button" onClick={() => setNotificationsOpen(value => !value)} aria-label="Notificaciones"><Bell size={16}/>{data.alerts.length > 0 && <i>{data.alerts.length}</i>}</button>{notificationsOpen && <div className="notification-popover"><header><b>Alertas RMS</b><button onClick={() => setNotificationsOpen(false)} aria-label="Cerrar">×</button></header>{data.alerts.length ? data.alerts.map(alert => <button key={alert.id} onClick={() => { setNotificationsOpen(false); openRms(alert.recommendationId) }}><b>{alert.title}</b><span>{alert.message}</span></button>) : <p className="notification-empty">Sin alertas</p>}</div>}</div>}
          <div className="session-identity" aria-label={`Sesión de ${sessionUser.name}, rol ${role}`}><span className="session-avatar" aria-hidden="true">{sessionUser.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</span><span className="session-copy"><b>{sessionUser.name}</b><small>{role}</small></span></div>
          <button className="logout-button" onClick={signOut}>Salir</button>
        </div>
      </header>

      <div className="system-demo-banner" role="status"><strong>{summaryConnection === 'connected' ? 'DATOS AGREGADOS EN VIVO' : summaryConnection === 'checking' ? 'VERIFICANDO CONEXIÓN' : summaryConnection === 'failed' ? 'ERROR DE CONEXIÓN' : 'MODO SIN CONEXIÓN'}</strong><span>{summaryConnection === 'connected' ? 'Resumen, Indicadores, RMS, Reservas y Caja consultan HMS_IW vía Vercel. Los módulos pendientes siguen en migración.' : summaryConnection === 'failed' ? 'El resumen no respondió correctamente. ' + (summaryError || 'Comprueba la configuración del servidor Vercel.') : summaryConnection === 'checking' ? 'Solicitando datos de Resumen a Google Sheets.' : 'El endpoint de Resumen no está disponible.'}</span></div>

      {active === 'Resumen' && cashflowPeriod && canViewCashflow && <CashflowView period={cashflowPeriod} onBack={() => setCashflowPeriod(null)}/>}
      {active === 'Resumen' && (!cashflowPeriod || !canViewCashflow) && <><section className="system-demo-banner" aria-busy={syncing} style={{flexWrap:'wrap',gap:'12px'}}><button className="icon-button" style={{width:'auto',padding:'8px 12px',display:'inline-flex',gap:'8px',alignItems:'center'}} disabled={syncing} onClick={() => void syncDatabase()}><RefreshCw size={16}/>{syncing ? 'Actualizando base de datos…' : 'Actualizar base de datos'}</button><span>Última actualización Cloudbeds: {lastSync ? new Intl.DateTimeFormat('es-MX',{timeZone:'America/Cancun',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(lastSync)) : 'Sin sincronización registrada'}</span><span role="status">{syncMessage}</span></section><SummaryView data={data} role={role} onOpenRms={openRms} onOpenCashflow={canViewCashflow ? setCashflowPeriod : undefined}/></>}
      {active === 'Indicadores' && indicatorsError && <div className="system-demo-banner" role="alert">{indicatorsError} · Usa Actualizar para reintentar.</div>}
      {active === 'Indicadores' && <IndicatorsView data={data} role={role}/>}
      {active === 'RMS / Tarifas' && rmsError && <div className="system-demo-banner" role="alert">{rmsError} · Usa Actualizar para reintentar.</div>}
      {active === 'RMS / Tarifas' && !rmsError && rmsUnresolved > 0 && <div className="system-demo-banner" role="alert">{rmsUnresolved} reservas sin categoría resuelta. La ocupación por tipo puede estar incompleta.</div>}
      {active === 'RMS / Tarifas' && <RatesView data={data} initialRecommendationId={selectedRecommendationId} onNotify={setToast}/>}
      {active === 'Reservas' && <ReservationsView
        reservations={data.reservations} onChange={updateReservations}
        onPersist={hotelService.reservationsCanWrite ? persistReservation : undefined}
        onPayment={hotelService.reservationsCanWrite ? persistPayment : undefined}
        onRequestCleaning={roomNumber => recordOperationEvent({roomNumber,actionType:'Limpieza solicitada',worker:role,eventId:'HMS-OP-'+crypto.randomUUID()})}
        onNotify={setToast}
      />}
      {active === 'Operación diaria' && operationError && <div className="system-demo-banner" role="alert">{operationError} <button onClick={() => void loadOperation(true)}>Reintentar</button></div>}
      {active === 'Operación diaria' && <OperationsView
        role={role} canWrite={hotelService.operationCanWrite && operationReady && !operationLoading} reservations={data.reservations} rooms={data.roomStates} tasks={data.operationTasks}
        days={data.operationDays} tours={data.tours} cashMovements={data.cashMovements}
        dailyOperation={data.dailyOperation}
        onReservationsChange={updateReservations} onRoomsChange={updateRooms} onTasksChange={updateTasks}
        onDaysChange={updateOperationDays} onPersistReservation={persistReservation} onOperationEvent={recordOperationEvent} onToursChange={updateTours}
        onCashMovementsChange={updateCashMovements} onTourPayment={recordTourPayment}
        onTourStatus={updateTourStatus} onNotify={setToast}
      />}
      {active === 'Caja' && <CashView
        role={role} reservations={data.reservations} movements={data.cashMovements} days={data.cashDays}
        inventory={data.inventory} purchaseRequests={data.purchaseRequests} initialPurchaseRequestId={cashPurchaseRequestId}
        onReservationsChange={updateReservations} onMovementsChange={updateCashMovements}
        onDaysChange={updateCashDays} onInventoryChange={updateInventory}
        onPurchaseRequestsChange={updatePurchaseRequests} onPurchaseRequestOpened={() => setCashPurchaseRequestId(undefined)}
        canWrite={hotelService.cashCanWrite}
        readReady={cashReady} readLoading={cashLoading || !cashLoaded} readError={cashError}
        onRetryRead={() => { void loadCash(true) }}
        inventoryReady={inventoryReady && !inventoryLoading}
        onInventoryPurchase={recordInventoryPurchase}
        onCreateCash={createCashMovement} onAnnulCash={annulCashMovement} onSaveCashDay={saveCashDay}
        onCloseCashDay={closeCashDay} onPayReservation={payFromCash} onRefundReservation={refundFromCash} onNotify={setToast}
      />}
      {active === 'Inventario' && <InventoryView
        role={role} items={data.inventory} requests={data.purchaseRequests}
        canWrite={hotelService.canWrite && inventoryReady && !inventoryLoading}
        onSaveCount={saveInventoryCount}
        onNotify={setToast}
      />}
      {active === 'Personal' && <StaffView
        role={role} persistence={staffPersistence} staff={data.staff} accounts={data.userAccounts} onStaffChange={updateStaff} onAccountsChange={updateUserAccounts} schedules={data.staffSchedules}
        timeEntries={data.staffTimeEntries} requests={data.staffRequests}
        onSchedulesChange={updateStaffSchedules} onTimeEntriesChange={updateStaffTimeEntries}
        onRequestsChange={updateStaffRequests} onNotify={setToast}
      />}
      {active === 'Configuración' && <SettingsView
        role={role} staff={data.staff} accounts={data.userAccounts}
        onStaffChange={updateStaff} onAccountsChange={updateUserAccounts}
        onSchedulesChange={updateStaffSchedules} onNotify={setToast}
      />}
    </main>
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>
}

function LoginScreen({ onLogin }: { onLogin: (principal: SessionUser) => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    try {
      const principal = await apiClient.login(password)
      setError(''); setPassword(''); onLogin(principal)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo conectar al servidor') } finally { setSubmitting(false) }
  }
  return <div className="login-shell">
    <section className="login-brand-panel"><div className="login-monogram">MS</div><small className="login-version">BUILD 1.17.0</small><p>ISLA HOLBOX · QUINTANA ROO</p><h1>Hotel Mis Sueños</h1><span>Sistema interno de operación y revenue management</span><div className="login-property-line"><b>17</b><small>habitaciones</small></div></section>
    <section className="login-form-panel"><form className="login-form" onSubmit={submit}><p className="eyebrow">ACCESO INTERNO</p><h2>Bienvenido</h2><p className="login-copy">Ingresa la clave temporal para acceder al panel administrativo.</p><label htmlFor="password">Contraseña</label><input id="password" autoFocus type="password" inputMode="numeric" pattern="[0-9]+" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value.replace(/[^0-9]/g, ''))} placeholder="Contraseña"/>{error && <div className="login-error">{error}</div>}<button type="submit" disabled={submitting}>{submitting ? "Conectando…" : "Entrar al sistema"}</button><small className="demo-note">Acceso interno · Acceso según perfil</small></form></section>
  </div>
}

export default App
