import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, Banknote, CalendarDays, ChevronRight, CircleDollarSign,
  CreditCard, FileText, Landmark, Plus, Receipt, Search, Trash2, WalletCards, X,
} from 'lucide-react'
import type {
  CashArea, CashDay, CashMovement, CashMovementCategory, CashMovementType,
  CashPaymentMethod, InventoryItem, PurchaseRequest, Reservation, Role,
} from '../types'
import { longDate, money } from '../utils'
import type { CashNewMovement } from '../services/cashService'
import type { InventoryPurchaseInput } from '../services/inventoryService'

interface CashViewProps {
  role: Role
  reservations: Reservation[]
  movements: CashMovement[]
  days: CashDay[]
  inventory: InventoryItem[]
  purchaseRequests: PurchaseRequest[]
  initialPurchaseRequestId?: string
  onReservationsChange: (updater: (rows: Reservation[]) => Reservation[]) => void
  onMovementsChange: (updater: (rows: CashMovement[]) => CashMovement[]) => void
  onDaysChange: (updater: (rows: CashDay[]) => CashDay[]) => void
  onInventoryChange: (updater: (rows: InventoryItem[]) => InventoryItem[]) => void
  onPurchaseRequestsChange: (updater: (rows: PurchaseRequest[]) => PurchaseRequest[]) => void
  onPurchaseRequestOpened: () => void
  canWrite: boolean
  readReady: boolean
  readLoading: boolean
  readError: string
  onRetryRead: () => void
  inventoryReady: boolean
  onInventoryPurchase: (input: InventoryPurchaseInput, purchaseId: string) => Promise<boolean>
  onCreateCash: (movement: CashNewMovement, movementId: string) => Promise<boolean>
  onPayReservation: (reservationKey: string, amount: number, method: CashPaymentMethod, paymentId: string, category: 'Pago de reserva' | 'Anticipo de reserva') => Promise<boolean>
  onRefundReservation: (reservationKey: string, amount: number, method: CashPaymentMethod, refundId: string, reason: string, date: string, confirmed: boolean) => Promise<boolean>
  onAnnulCash: (movementId: string, reason: string) => Promise<boolean>
  onSaveCashDay: (date: string, fields: { openingCash?: number; countedCash?: number }) => Promise<boolean>
  onCloseCashDay: (date: string, note: string, acceptDifference: boolean) => Promise<boolean>
  onNotify: (message: string) => void
}

type Draft = {
  type: CashMovementType
  amount: string
  paymentMethod: CashPaymentMethod
  category: CashMovementCategory
  description: string
  reservationId: string
  confirmedRefund: boolean
  purchaseRequestId: string
  supplier: string
  place: string
  purchaseItems: Array<{ id: string; product: string; quantity: string; unit: string; total: string }>
}

function operationalToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(part => [part.type, part.value]))
  return parts.year + '-' + parts.month + '-' + parts.day
}

const incomeCategories: CashMovementCategory[] = ['Anticipo de reserva', 'Depósito', 'Otro ingreso', 'Pago de reserva', 'Venta de restaurante']
export const expenseCategories: CashMovementCategory[] = ['Agua', 'Cocina', 'Comisiones', 'Gasto externo', 'Lavandería', 'Luz', 'Mantenimiento', 'Otro gasto', 'Reembolso', 'Restaurante', 'Salarios', 'Servicios']
const methods: CashPaymentMethod[] = ['Efectivo', 'Tarjeta', 'Transferencia']
const newPurchaseItem = () => ({ id: crypto.randomUUID(), product: '', quantity: '', unit: '', total: '' })
const areaForCategory: Record<CashMovementCategory, CashArea> = {
  'Pago de reserva': 'Reservas',
  'Anticipo de reserva': 'Reservas',
  'Venta de restaurante': 'Restaurante',
  'Otro ingreso': 'Recepción',
  'Compra de inventario': 'Administración',
  Agua: 'Administración',
  Cocina: 'Restaurante',
  Restaurante: 'Restaurante',
  Depósito: 'Administración',
  Comisiones: 'Administración',
  'Gasto externo': 'Administración',
  Luz: 'Administración',
  Salarios: 'Administración',
  Mantenimiento: 'Mantenimiento',
  Lavandería: 'Lavandería',
  Servicios: 'Administración',
  Reembolso: 'Recepción',
  'Gastos externos': 'Administración',
  'Retiro de efectivo': 'Administración',
  'Otro gasto': 'Otros',
  'Cobro de tour': 'Recepción',
  'Pago a proveedor de tour': 'Administración',
  'Comisión de tour a recepción': 'Administración',
  'Pago al hotel por tour': 'Administración',
  'Sin clasificar': 'Otros',
}

const freshDraft = (type: CashMovementType): Draft => ({
  type,
  amount: '',
  paymentMethod: 'Efectivo',
  category: type === 'Entrada' ? 'Pago de reserva' : 'Mantenimiento',
  description: '',
  reservationId: '',
  confirmedRefund: false,
  purchaseRequestId: '',
  supplier: '',
  place: '',
  purchaseItems: type === 'Salida' ? [newPurchaseItem()] : [],
})

const activeReservation = (reservation: Reservation) => !['Cancelada', 'No show'].includes(reservation.status)
const balance = (reservation: Reservation) => Math.max(0, reservation.total - reservation.paid)

export function CashView({
  role, reservations, movements, days, inventory, purchaseRequests, initialPurchaseRequestId,
  onReservationsChange, onMovementsChange, onDaysChange, onInventoryChange,
  onPurchaseRequestsChange, onPurchaseRequestOpened, canWrite, readReady, readLoading, readError, onRetryRead, inventoryReady, onInventoryPurchase, onCreateCash, onPayReservation, onRefundReservation, onAnnulCash, onSaveCashDay, onCloseCashDay, onNotify,
}: CashViewProps) {
  const today = operationalToday()
  const [chosenDate, setSelectedDate] = useState(operationalToday)
  const selectedDate = role === 'Gerencia' ? today : chosenDate
  const [period, setPeriod] = useState('month')
  const [from, setFrom] = useState(today.slice(0,7)+'-01')
  const [to, setTo] = useState(today)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [selectedMovement, setSelectedMovement] = useState<CashMovement | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'Todos' | CashMovementType>('Todos')
  const [methodFilter, setMethodFilter] = useState<'Todos' | CashPaymentMethod | 'Sin registro'>('Todos')
  const [counted, setCounted] = useState('')
  const [openingDraft, setOpeningDraft] = useState('')
  const [closeNote, setCloseNote] = useState('')
  const [acceptDifference, setAcceptDifference] = useState(false)
  const [saving, setSaving] = useState(false)
  const retry = useRef<{ key: string; id: string } | null>(null)
  const [formError, setFormError] = useState('')

  const canAccess = ['Dueño', 'Gerencia', 'Administración', 'Recepción'].includes(role)
  const canAnnul = ['Dueño', 'Gerencia', 'Administración'].includes(role)
  const cashOnly = role === 'Gerencia'
  const summaryMovements = cashOnly ? movements.filter(item => item.paymentMethod === 'Efectivo') : movements
  const recordedDay = days.find(item => item.date === selectedDate)
  const day: CashDay = recordedDay ?? { date: selectedDate, openingCash: 0 }
  const isClosed = recordedDay?.closed === true
  const hasOpening = Boolean(recordedDay) && recordedDay?.openingKnown !== false
  const dayMovements = movements.filter(item => item.date === selectedDate && item.status !== 'Anulado')
  const activeMovements = dayMovements.filter(item => item.status === 'Registrado')
  const weekStart = new Date(today+'T00:00:00Z')
  weekStart.setUTCDate(weekStart.getUTCDate() - (weekStart.getUTCDay()+6)%7)
  const start = cashOnly ? today : period === 'custom' ? from : period === 'today' ? today : period === 'week' ? weekStart.toISOString().slice(0,10) : period === 'year' ? today.slice(0,4)+'-01-01' : today.slice(0,7)+'-01'
  const end = !cashOnly && period === 'custom' ? to : today
  const validPeriod = Boolean(start && end && start <= end && end <= today)
  const periodMovements = summaryMovements.filter(item => validPeriod && item.date >= start && item.date <= end)
  const periodActive = periodMovements.filter(item => item.status === 'Registrado')
  const summaryReady = readReady && validPeriod
  const entries = periodActive.filter(item => item.type === 'Entrada').reduce((sum, item) => sum + item.amount, 0)
  const exits = periodActive.filter(item => item.type === 'Salida').reduce((sum, item) => sum + item.amount, 0)
  const cashEntries = activeMovements.filter(item => item.type === 'Entrada' && item.paymentMethod === 'Efectivo').reduce((sum, item) => sum + item.amount, 0)
  const cashExits = activeMovements.filter(item => item.type === 'Salida' && item.paymentMethod === 'Efectivo').reduce((sum, item) => sum + item.amount, 0)
  const expectedCash = hasOpening ? day.openingCash + cashEntries - cashExits : null
  const knownReservations = reservations.filter(item => activeReservation(item) && item.paymentKnown !== false)
  const pendingReservations = knownReservations.filter(item => balance(item) > 0).sort((a, b) => balance(b) - balance(a))
  const refundableReservations = reservations.filter(item => item.paymentKnown !== false && item.status !== 'Desconocido' && item.paid > 0 && Number.isFinite(item.sourceBalance) && item.sourceBalance! >= 0 && Math.abs(item.total - item.paid - item.sourceBalance!) < .005).sort((a,b) => b.checkIn.localeCompare(a.checkIn))
  const readyPurchaseRequests = purchaseRequests.filter(item => item.status === 'Tomada en cuenta')
  const hasCashData = readReady
  const unverifiedMovements = periodMovements.filter(item => item.status === 'Por revisar')
  const unknownMethods = periodActive.filter(item => item.paymentMethod === 'Sin registro')
  // New movements are safely validated against current HMS_IW in the POST.
  // A failed initial GET must not disable the form; edits of existing
  // ledger/closure records still require a verified snapshot.
  const validOperationalDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) && selectedDate <= today && (!cashOnly || selectedDate === today)
  const allowNewMovement = canWrite && !isClosed && validOperationalDate
  const allowCashWrite = allowNewMovement && readReady && !readLoading

  const openPurchaseRequest = (request: PurchaseRequest) => {
    const next = freshDraft('Salida')
    next.category = 'Compra de inventario'
    next.purchaseRequestId = request.id
    next.description = `Compra basada en ${request.id}`
    next.purchaseItems = request.items.map(item => ({
      id: crypto.randomUUID(),
      product: item.product,
      quantity: String(item.quantity),
      unit: item.unit,
      total: '',
    }))
    onNotify('La compra de inventario requiere conectar su flujo de escritura en Inventory. No se registró un gasto.')
    setDraft(null)
  }

  useEffect(() => {
    if (!initialPurchaseRequestId) return
    const request = purchaseRequests.find(item => item.id === initialPurchaseRequestId)
    if (request?.status === 'Tomada en cuenta') openPurchaseRequest(request)
    onPurchaseRequestOpened()
  }, [initialPurchaseRequestId])

  const methodTotals = (cashOnly ? ['Efectivo'] : ['Efectivo', 'Banco', ...(unknownMethods.length ? ['Sin registro'] : []), 'Combinado']).map(method => {
    const matches = (item: typeof periodActive[number]) => method === 'Combinado' || (method === 'Banco' ? ['Tarjeta','Transferencia'].includes(item.paymentMethod) : item.paymentMethod === method)
    return {
      method,
      entries: periodActive.filter(item => item.type === 'Entrada' && matches(item)).reduce((sum, item) => sum + item.amount, 0),
      exits: periodActive.filter(item => item.type === 'Salida' && matches(item)).reduce((sum, item) => sum + item.amount, 0),
    }
  })

  // A separate estimate, never a new ledger expense or a confirmed bank deposit.
  const firstDataRate = 0.0377
  const bankProcessorFee = periodActive.filter(item => item.type === 'Entrada' && item.paymentMethod === 'Tarjeta' && item.reservationId).reduce((sum,item) => {
    const grossCents = Math.round(item.amount * 100)
    return sum + grossCents - Math.round(grossCents * (10000 - Math.round(firstDataRate * 10000)) / 10000)
  },0) / 100
  const bankTotals = methodTotals.find(item => item.method === 'Banco')
  const bankNetEstimate = bankTotals ? bankTotals.entries - bankTotals.exits - bankProcessorFee : null

  const expensesByCategory = useMemo(() => {
    const totals = new Map<CashMovementCategory, number>()
    periodActive.filter(item => item.type === 'Salida').forEach(item => totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount))
    return [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0],'es'))
  }, [periodActive])

  const filtered = dayMovements.filter(item => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || [item.id, item.description, item.area, item.category, item.reservationId, item.tourId, item.purchaseId, item.purchaseRequestId]
      .some(value => value?.toLowerCase().includes(query))
    return matchesSearch && (typeFilter === 'Todos' || item.type === typeFilter) && (methodFilter === 'Todos' || item.paymentMethod === methodFilter)
  }).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))

  if (!canAccess) return <section className="page"><div className="page-heading"><div><p className="eyebrow">CONTROL FINANCIERO</p><h1>Caja</h1><p>Registro operativo de entradas y salidas.</p></div></div><div className="access-note">Tu rol no tiene acceso al movimiento de dinero. Dueño, Gerencia, Administración y Recepción pueden usar este módulo.</div></section>

  const openForm = (type: CashMovementType, reservationId = '') => {
    if (!allowNewMovement) { onNotify('Selecciona una fecha operativa válida y abierta.'); return }
    const next = freshDraft(type)
    if (reservationId) {
      next.reservationId = reservationId
      next.category = 'Pago de reserva'
    }
    setFormError('')
    setDraft(next)
  }

  const switchDraftType = (type: CashMovementType) => setDraft(current => current ? freshDraft(type) : null)

  const saveMovement = async () => {
    if (!draft || saving || !allowNewMovement) return
    const isInventory = draft.type === 'Salida' && draft.category === 'Compra de inventario'
    const amount = isInventory
      ? Math.round(draft.purchaseItems.reduce((sum,item) => sum + Number(item.total),0)*100)/100
      : Number(draft.amount)
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(amount * 100) - amount * 100) > .00001) {
      setFormError('Ingresa un monto válido de hasta dos decimales.')
      return
    }
    const linksReservation = draft.type === 'Entrada' && ['Pago de reserva', 'Anticipo de reserva'].includes(draft.category)
    const isRefund = draft.type === 'Salida' && draft.category === 'Reembolso'
    const reservation = reservations.find(item => item.subReservationId === draft.reservationId)
    if ((linksReservation || isRefund) && selectedDate !== today) {
      setFormError('Los pagos y reembolsos de reservas se registran en la fecha operativa actual, no de forma retroactiva.')
      return
    }
    if ((linksReservation || isRefund) && (!reservation || reservation.paymentKnown === false)) {
      setFormError('Selecciona una reserva conciliada con monto pagado conocido.')
      return
    }
    if (linksReservation && reservation && amount > balance(reservation)) {
      setFormError(`El pago supera el saldo de ${money(balance(reservation))}.`)
      return
    }
    if (isRefund) {
      if (!reservation || !refundableReservations.some(item => item.subReservationId === reservation.subReservationId)) {
        setFormError('Selecciona una reserva con monto pagado y saldo conciliados.')
        return
      }
      if (amount > reservation.paid) {
        setFormError('El reembolso supera el importe pagado de ' + money(reservation.paid) + '.')
        return
      }
      if (!draft.confirmedRefund) {
        setFormError('Confirma que el importe ya fue devuelto al huésped.')
        return
      }
    }
    if (!draft.description.trim()) {
      setFormError('Indica un concepto para el movimiento.')
      return
    }
    if (isInventory) {
      if (selectedDate !== today || !inventoryReady) {
        setFormError('La compra de Inventario requiere los productos cargados y la fecha actual.')
        return
      }
      if (!draft.purchaseItems.length || draft.purchaseItems.some(item =>
        !item.product || !item.quantity || !item.total ||
        !Number.isFinite(Number(item.quantity)) || Number(item.quantity)<=0 ||
        !Number.isFinite(Number(item.total)) || Number(item.total)<0 ||
        Math.abs(Number(item.quantity)*100-Math.round(Number(item.quantity)*100))>0.00001 ||
        Math.abs(Number(item.total)*100-Math.round(Number(item.total)*100))>0.00001) ||
        new Set(draft.purchaseItems.map(item => item.product)).size !== draft.purchaseItems.length) {
        setFormError('Revisa los productos, cantidades, totales y posibles duplicados de la factura.')
        return
      }
      if (draft.purchaseItems.some(item => !inventory.some(stock => stock.name===item.product))) {
        setFormError('Selecciona únicamente productos existentes en Inventory.')
        return
      }
    }
    const allowedIndependent = draft.type === 'Entrada'
      ? ['Depósito', 'Venta de restaurante', 'Otro ingreso']
      : expenseCategories.filter(category => category !== 'Reembolso')
    if (!linksReservation && !isRefund && !isInventory && !allowedIndependent.includes(draft.category)) {
      setFormError('Este movimiento requiere conectar Inventario, Tours o el flujo especializado correspondiente.')
      return
    }
    const key = JSON.stringify({draft,selectedDate,amount})
    const id = retry.current?.key === key ? retry.current.id :
      (isInventory ? 'HMS-BUY-' : 'HMS-CASH-') + crypto.randomUUID()
    retry.current = {key,id}
    setSaving(true)
    try {
      const ok = isInventory
        ? await onInventoryPurchase({
            items:draft.purchaseItems.map(item => ({product:item.product,quantity:Number(item.quantity),unit:item.unit,total:Number(item.total)})),
            method:draft.paymentMethod, description:draft.description.trim(), supplier:draft.supplier.trim(), place:draft.place.trim(),
          }, id)
        : isRefund && reservation
        ? await onRefundReservation(reservation.subReservationId,amount,draft.paymentMethod,id,draft.description.trim(),selectedDate,draft.confirmedRefund)
        : linksReservation && reservation
        ? await onPayReservation(reservation.subReservationId,amount,draft.paymentMethod,id,
            draft.category as 'Pago de reserva' | 'Anticipo de reserva')
        : await onCreateCash({
            type:draft.type,date:selectedDate,amount,paymentMethod:draft.paymentMethod,
            category:draft.category,description:draft.description.trim(),
          },id)
      if (ok) {
        retry.current = null
        setDraft(null)
        onNotify(isRefund ? 'Reembolso registrado en Caja y reserva · ' + money(amount) : `${draft.type} registrada en Google Sheets · ${money(amount)}`)
      } else setFormError('No se confirmó el registro del movimiento.')
    } catch (error) {
      console.warn('Movimiento de caja no confirmado',error)
      setFormError(error instanceof Error ? error.message : 'No se confirmó el movimiento. Verifica el registro antes de repetir.')
    } finally { setSaving(false) }
  }

  const saveOpening = async () => {
    if (saving || !allowCashWrite) return
    if (openingDraft.trim() === '' || !Number.isFinite(Number(openingDraft)) || Number(openingDraft) < 0) {
      onNotify('Ingresa un fondo inicial válido, incluido cero si corresponde.')
      return
    }
    setSaving(true)
    try {
      await onSaveCashDay(selectedDate,{openingCash:Number(openingDraft)})
      setOpeningDraft('')
      onNotify('Fondo inicial guardado')
    } catch (error) {
      console.warn(error);onNotify('No se guardó el fondo inicial')
    } finally { setSaving(false) }
  }

  const saveCount = async () => {
    if (saving || !allowCashWrite || !hasOpening) return
    if (counted.trim()==='' || !Number.isFinite(Number(counted)) || Number(counted)<0) {
      onNotify('Ingresa un conteo de efectivo válido.')
      return
    }
    setSaving(true)
    try {
      await onSaveCashDay(selectedDate,{countedCash:Number(counted)})
      setCounted('')
      onNotify('Conteo de efectivo guardado')
    } catch (error) {
      console.warn(error);onNotify('No se guardó el conteo')
    } finally { setSaving(false) }
  }

  const closeDay = async () => {
    if (!recordedDay || recordedDay.countedCash===undefined || saving || !allowCashWrite) return
    if (difference != null && Math.abs(difference) > .009 && (!acceptDifference || !closeNote.trim())) {
      onNotify('Explica y acepta expresamente la diferencia antes de cerrar.')
      return
    }
    setSaving(true)
    try {
      await onCloseCashDay(selectedDate,closeNote,acceptDifference)
      setCloseNote('')
      setAcceptDifference(false)
      onNotify('Cierre de Caja registrado en Google Sheets')
    } catch (error) {
      console.warn(error);onNotify('No se pudo cerrar el día de Caja')
    } finally {setSaving(false)}
  }

  const annul = async (movement: CashMovement, reason: string) => {
    if (saving || !canAnnul || !allowCashWrite || (cashOnly && movement.date !== today)) return
    const independent = !movement.reservationId && !movement.tourId && !movement.purchaseId &&
      !['Pago de reserva','Anticipo de reserva','Compra de inventario','Cobro de tour',
        'Pago a proveedor de tour','Comisión de tour a recepción'].includes(movement.category)
    if (!independent) {
      onNotify('La anulación requiere conciliarse desde el módulo de origen.')
      return
    }
    setSaving(true)
    try {
      const ok = await onAnnulCash(movement.id,reason)
      if (!ok) throw new Error('No se confirmó la anulación.')
      onMovementsChange(rows => rows.filter(item => item.id !== movement.id))
      setSelectedMovement(null)
      onNotify('Movimiento anulado y excluido de Caja.')
    } catch (error) {
      console.warn(error);onNotify(error instanceof Error ? error.message : 'No se confirmó la anulación')
    } finally {setSaving(false)}
  }

  const difference = day.countedCash === undefined || expectedCash === null ? undefined : day.countedCash - expectedCash

  return <section className="page cash-page">
    <section className="page-heading cash-heading">
      <div><p className="eyebrow">CONTROL FINANCIERO OPERATIVO</p><h1>Caja</h1><p>{cashOnly ? 'Registro de movimientos de hoy y control de efectivo.' : 'Todo movimiento real de dinero, con responsable y trazabilidad.'}</p></div>
      <div className="cash-heading-actions">
        <label><span>FECHA DE OPERACIÓN</span><input type="date" value={selectedDate} max={today} disabled={cashOnly} onChange={event => setSelectedDate(event.target.value)}/></label>
        <button className="cash-add expense" disabled={!allowNewMovement || saving} onClick={() => openForm('Salida')}><Receipt size={15}/> Registrar gasto</button>
        <button className="cash-add income" disabled={!allowNewMovement || saving} onClick={() => openForm('Entrada')}><Plus size={15}/> Registrar entrada</button>
      </div>
    </section>

    {!readReady && <div className="cash-connection-notice" role="status"><div><b>{readLoading ? 'Consultando Caja…' : 'No se pudo actualizar Caja'}</b><span>{readLoading ? 'Puedes preparar un movimiento. Se validará contra HMS_IW antes de guardarlo.' : (readError || 'No hay una lectura confirmada de HMS_IW.') + ' Puedes registrar un movimiento; el servidor comprobará el día antes de guardarlo.'}</span></div>{!readLoading && <button type="button" onClick={onRetryRead}>Reintentar consulta</button>}</div>}
    {isClosed && <div className="cash-connection-notice" role="status"><div><b>Día cerrado</b><span>{cashOnly ? 'El registro de hoy está cerrado.' : 'Selecciona otra fecha abierta para registrar movimientos.'}</span></div></div>}
    {!validOperationalDate && <div className="cash-connection-notice" role="status">Selecciona una fecha válida que no sea futura.</div>}
    <section className="panel cash-ledger" style={{marginBottom:16,padding:16}}>
      <header style={{padding:0,flexWrap:'wrap',gap:12}}><div><span>{cashOnly ? 'HOY · MXN' : 'ACUMULADO · MXN'}</span><h2>{cashOnly ? 'Resumen de efectivo' : 'Resumen financiero'}</h2></div>{!cashOnly && <select aria-label="Periodo del resumen" value={period} onChange={e=>setPeriod(e.target.value)}><option value="today">Hoy</option><option value="week">Esta semana</option><option value="month">Este mes</option><option value="year">Este año</option><option value="custom">Personalizado</option></select>}</header>
      {!cashOnly && period==='custom' && <div className="cash-toolbar" style={{display:'flex',flexWrap:'wrap'}}><label>Desde <input type="date" max={today} value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Hasta <input type="date" max={today} value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
      <p style={{fontSize:12}}>{validPeriod ? (cashOnly ? longDate(today) : longDate(start)+' — '+longDate(end)) : 'Selecciona un rango válido.'}</p>
      <section className="cash-summary" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))'}}>
        <article><span>{cashOnly ? 'Entradas en efectivo' : 'Entradas'}</span><strong className="positive">{summaryReady ? money(entries) : '—'}</strong></article>
        <article><span>{cashOnly ? 'Gastos en efectivo' : 'Gastos'}</span><strong className="negative">{summaryReady ? money(exits) : '—'}</strong></article>
        {cashOnly ? <article><span>Efectivo esperado</span><strong className={expectedCash !== null && expectedCash < 0 ? 'negative' : 'positive'}>{summaryReady && expectedCash !== null ? money(expectedCash) : '—'}</strong>{!hasOpening && <small>Registra el fondo inicial</small>}</article> : <article><span>Flujo neto</span><strong className={entries-exits>=0?'positive':'negative'}>{summaryReady ? money(entries-exits) : '—'}</strong></article>}
      </section>
      {!cashOnly && <div className="table-scroll"><table className="cash-table" style={{minWidth:0,width:'100%'}}><thead><tr><th>Método</th><th>Entradas</th><th>Gastos</th><th>Neto</th></tr></thead><tbody>{methodTotals.map(m=><tr key={m.method}><td>{m.method}</td><td className="positive">{summaryReady?money(m.entries):'—'}</td><td className="negative">{summaryReady?money(m.exits):'—'}</td><td>{summaryReady?money(m.entries-m.exits):'—'}</td></tr>)}</tbody></table></div>}
      {!cashOnly && <div style={{marginTop:12}}><section className="cash-summary" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
        <article><span>Comisión First Data ({(firstDataRate*100).toFixed(2)}%)</span><strong className="negative">{summaryReady?money(bankProcessorFee):'—'}</strong><small>Cobros de reserva con tarjeta</small></article>
        <article><span>Flujo bancario neto estimado</span><strong>{summaryReady&&bankNetEstimate!==null?money(bankNetEstimate):'—'}</strong><small>Entradas de Banco menos gastos y comisión estimada</small></article>
      </section><p style={{fontSize:12}}>Estimación del periodo, no saldo bancario conciliado. No considera desfases de liquidación. Si First Data ya se registró como gasto, verifica que no se duplique.</p></div>}
      {(unverifiedMovements.length>0||unknownMethods.length>0)&&<p role="status">{unverifiedMovements.length} movimientos con estado por revisar (excluidos) · {unknownMethods.length} sin método identificado.</p>}
      {!cashOnly && <details style={{marginTop:16}}><summary style={{cursor:'pointer',fontWeight:600}}>Gastos por categoría</summary>{summaryReady ? expensesByCategory.length ? expensesByCategory.map(([category,amount])=><div key={category} style={{display:'grid',gridTemplateColumns:'minmax(90px,1fr) 2fr auto',alignItems:'center',gap:10,marginTop:10}}><span>{category}</span><div style={{background:'#e8e0d4',height:8,borderRadius:4}}><div style={{background:'#758365',height:8,borderRadius:4,width:(exits>0?amount/exits*100:0)+'%'}}/></div><b>{money(amount)}</b></div>) : <p>Sin gastos registrados.</p> : <p>Sin lectura confirmada.</p>}</details>}
    </section>

    <section className="cash-layout">
      <section className="panel cash-ledger">
        <header><div><span>MOVIMIENTOS DEL DÍA</span><h2>{longDate(selectedDate)}</h2></div><b>{filtered.length} registros</b></header>
        <div className="cash-toolbar">
          <label className="cash-search"><Search size={14}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar concepto, ID o reserva"/></label>
          <select value={typeFilter} onChange={event => setTypeFilter(event.target.value as typeof typeFilter)}><option>Todos</option><option>Entrada</option><option>Salida</option></select>
          <select value={methodFilter} onChange={event => setMethodFilter(event.target.value as typeof methodFilter)}><option>Todos</option>{methods.map(item => <option key={item}>{item}</option>)}<option>Sin registro</option></select>
        </div>
        <div className="table-scroll"><table className="cash-table"><thead><tr><th>Hora / ID</th><th>Concepto / categoría</th><th>Método</th><th>Entrada</th><th>Salida</th><th>Responsable</th><th></th></tr></thead><tbody>
          {filtered.map(item => <tr key={item.id} className={item.status === 'Anulado' ? 'annulled' : ''} onClick={() => setSelectedMovement(item)}>
            <td><b>{item.time}</b><small>{item.id}</small></td><td><b>{item.description}</b><small>{item.category}{item.tourId ? ` · ${item.tourId}` : item.reservationId ? ` · ${item.reservationId}` : ''}</small></td><td><span className={`cash-method ${item.paymentMethod.toLowerCase()}`}>{item.paymentMethod}</span></td><td className="money-cell positive">{item.type === 'Entrada' ? money(item.amount) : '—'}</td><td className="money-cell negative">{item.type === 'Salida' ? money(item.amount) : '—'}</td><td>{item.createdBy}{item.status === 'Anulado' && <small className="annulled-label">ANULADO</small>}{item.status === 'Por revisar' && <small className="annulled-label">ESTADO POR REVISAR</small>}</td><td><button className="row-open" aria-label="Ver movimiento"><ChevronRight size={15}/></button></td>
          </tr>)}
        </tbody></table></div>
        {!filtered.length && <div className="cash-empty"><WalletCards size={24}/><b>Sin movimientos</b><span>No hay registros que coincidan con los filtros.</span></div>}
      </section>

      <aside className="cash-side">
        <details className="panel cash-control"><summary style={{padding:16,cursor:"pointer",fontWeight:600}}>Control de efectivo · {isClosed ? "Día cerrado" : "Caja abierta"}</summary><div className="cash-control-body">
          <div><span>Fondo inicial</span><b>{hasOpening ? money(day.openingCash) : 'Sin registro'}</b></div><div><span>Movimiento neto</span><b>{hasCashData ? money(cashEntries - cashExits) : '—'}</b></div><div className="expected"><span>Efectivo esperado</span><b>{expectedCash !== null ? money(expectedCash) : '—'}</b></div>
          {day.countedCash !== undefined && <div className="count-result"><span>Efectivo contado</span><b>{money(day.countedCash)}</b><em className={difference === 0 ? 'positive' : 'negative'}>{difference === 0 ? 'Caja cuadrada' : `Diferencia ${money(difference ?? 0)}`}</em></div>}
          <label><span>FONDO INICIAL</span><div><input type="number" min="0" step="0.01" disabled={saving || !allowCashWrite} value={openingDraft} onChange={event => setOpeningDraft(event.target.value)} placeholder={recordedDay ? money(day.openingCash) : 'Registrar apertura'}/><button disabled={saving || !allowCashWrite} onClick={() => void saveOpening()}>Guardar fondo</button></div></label>
          <label><span>REGISTRAR CONTEO</span><div><input type="number" min="0" step="0.01" disabled={!hasOpening || saving || !allowCashWrite} value={counted} onChange={event => setCounted(event.target.value)} placeholder="0.00"/><button disabled={!hasOpening || saving || !allowCashWrite} onClick={() => void saveCount()}>Guardar conteo</button></div></label>
          <label><span>CIERRE DEL DÍA</span><div><input value={closeNote} disabled={!recordedDay || saving || !allowCashWrite} onChange={event => setCloseNote(event.target.value)} placeholder="Nota de cierre / justificación"/></div></label>
          {difference !== undefined && Math.abs(difference) > .009 && <label><input type="checkbox" disabled={isClosed || saving} checked={acceptDifference} onChange={event => setAcceptDifference(event.target.checked)}/> Acepto la diferencia de efectivo indicada</label>}
          <button className="primary-action" disabled={!recordedDay || recordedDay.countedCash === undefined || saving || !allowCashWrite} onClick={() => void closeDay()}>{isClosed ? 'Día cerrado' : 'Cerrar caja del día'}</button>
        </div></details>

        <section className="panel cash-purchase-requests"><header><div><span>COMPRAS AUTORIZADAS</span><h2>Solicitudes listas</h2></div><b>{readyPurchaseRequests.length}</b></header><div>{readyPurchaseRequests.length ? readyPurchaseRequests.map(request => <button key={request.id} disabled title="Compras se conectan en Inventario" onClick={() => openPurchaseRequest(request)}><span><b>{request.id}</b><small>{request.items.length} productos · solicitó {request.createdBy}</small></span><strong>{money(request.estimatedTotal)}</strong><ChevronRight size={14}/></button>) : <small>No hay solicitudes tomadas en cuenta.</small>}</div></section>

      </aside>
    </section>

    {draft && <MovementDialog draft={draft} reservations={pendingReservations} refundableReservations={refundableReservations} inventory={inventory} error={formError} saving={saving} canWrite={allowNewMovement} inventoryReady={inventoryReady} onChange={setDraft} onSwitchType={switchDraftType} onClose={() => {if (!saving) {setDraft(null);retry.current=null}}} onSave={() => void saveMovement()}/>}
    {selectedMovement && (!cashOnly || selectedMovement.date === today) && <MovementDetail movement={selectedMovement} canAnnul={canAnnul && allowCashWrite && !saving} onClose={() => setSelectedMovement(null)} onAnnul={reason => void annul(selectedMovement,reason)}/>}
  </section>
}

export function MovementDialog({ draft, reservations, refundableReservations, inventory, error, saving, canWrite, inventoryReady, onChange, onSwitchType, onClose, onSave }: {
  draft: Draft
  reservations: Reservation[]
  refundableReservations: Reservation[]
  inventory: InventoryItem[]
  error: string
  saving: boolean
  canWrite: boolean
  inventoryReady: boolean
  onChange: (draft: Draft) => void
  onSwitchType: (type: CashMovementType) => void
  onClose: () => void
  onSave: () => void
}) {
  const [refundSearch, setRefundSearch] = useState('')
  const categories = draft.type === 'Entrada' ? incomeCategories : draft.category === 'Compra de inventario' ? ['Compra de inventario' as CashMovementCategory, ...expenseCategories] : expenseCategories
  const isRefund = draft.type === 'Salida' && draft.category === 'Reembolso'
  const refundMatches = refundableReservations.filter(item => !refundSearch.trim() || [item.guestName, item.id, item.subReservationId, item.checkIn, item.checkOut].some(value => String(value ?? '').toLowerCase().includes(refundSearch.trim().toLowerCase())))
  const refundOptions = refundMatches.slice(0, 80)
  const selectedRefund = refundableReservations.find(item => item.subReservationId === draft.reservationId)
  if (selectedRefund && !refundOptions.some(item => item.subReservationId === selectedRefund.subReservationId)) refundOptions.unshift(selectedRefund)
  const linkedReservation = (isRefund ? refundableReservations : reservations).find(item => item.subReservationId === draft.reservationId)
  const needsReservation = draft.type === 'Entrada' && ['Pago de reserva', 'Anticipo de reserva'].includes(draft.category)
  const isInventory = draft.type === 'Salida' && draft.category === 'Compra de inventario'
  const invoiceTotal = draft.purchaseItems.reduce((sum, item) => sum + Number(item.total || 0), 0)
  const inventoryUnits = Object.fromEntries(inventory.map(item => [item.name, item.unit]))
  const inventoryProducts = Object.keys(inventoryUnits).sort()
  const changeCategory = (category: CashMovementCategory) => onChange({
    ...draft,
    category,
    reservationId: '',
    confirmedRefund: false,
    purchaseRequestId: category === 'Compra de inventario' ? draft.purchaseRequestId : '',
    purchaseItems: category === 'Compra de inventario'
      ? draft.purchaseItems.length ? draft.purchaseItems : [newPurchaseItem()]
      : [],
  })
  const updatePurchaseItem = (id: string, changes: Partial<Draft['purchaseItems'][number]>) => onChange({
    ...draft,
    purchaseItems: draft.purchaseItems.map(item => item.id === id ? { ...item, ...changes } : item),
  })
  const removePurchaseItem = (id: string) => onChange({
    ...draft,
    purchaseItems: draft.purchaseItems.filter(item => item.id !== id),
  })
  return <div className="dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="cash-dialog">
    <header><div><span>NUEVO MOVIMIENTO</span><h2>{draft.type === 'Entrada' ? 'Registrar entrada de dinero' : 'Registrar gasto'}</h2><p>El movimiento quedará ligado al usuario y no podrá eliminarse.</p></div><button onClick={onClose} aria-label="Cerrar"><X size={17}/></button></header>
    <div className="cash-type-switch"><button className={draft.type === 'Entrada' ? 'active income' : ''} onClick={() => onSwitchType('Entrada')}>Entrada</button><button className={draft.type === 'Salida' ? 'active expense' : ''} onClick={() => onSwitchType('Salida')}>Salida</button></div>
    <div className="cash-form">
      {draft.purchaseRequestId && <div className="linked-purchase-request full"><FileText size={16}/><p><b>Compra ligada a {draft.purchaseRequestId}</b><span>Esta factura es editable: ajusta, elimina o añade productos según lo comprado realmente. La solicitud original no cambiará.</span></p></div>}
      <label className="full"><span>Categoría</span><select value={draft.category} onChange={event => changeCategory(event.target.value as CashMovementCategory)}>{categories.map(item => <option key={item} disabled={item === 'Compra de inventario' && !inventoryReady}>{item}{item === 'Compra de inventario' && !inventoryReady ? ' · pendiente' : ''}</option>)}</select></label>
      {needsReservation && <label className="full"><span>Reserva pendiente de pago</span><select value={draft.reservationId} onChange={event => onChange({ ...draft, reservationId: event.target.value })}><option value="">Seleccionar reserva…</option>{reservations.map(item => <option key={item.subReservationId} value={item.subReservationId}>{item.guestName} · {item.roomNumber ?? item.roomType} · saldo {money(balance(item))}</option>)}</select></label>}
      {isRefund && <><label className="full"><span>Buscar reserva para reembolso</span><input value={refundSearch} onChange={event => setRefundSearch(event.target.value)} placeholder="Nombre, ID o fecha de entrada"/></label>
      <label className="full"><span>Reserva a reembolsar</span><select value={draft.reservationId} onChange={event => onChange({ ...draft, reservationId: event.target.value, confirmedRefund:false })}><option value="">Seleccionar reserva…</option>{refundOptions.map(item => <option key={item.subReservationId} value={item.subReservationId}>{item.guestName} · {item.checkIn} · pagado {money(item.paid)}</option>)}</select>{refundMatches.length > 80 && <small>Se muestran las 80 más recientes. Busca por nombre o ID.</small>}{!refundOptions.length && <small>No se encontraron reservas con pagos conciliados.</small>}</label></>}
      {linkedReservation && <div className="reservation-payment-preview full"><span><small>Huésped</small><b>{linkedReservation.guestName}</b></span><span><small>Total</small><b>{money(linkedReservation.total)}</b></span><span><small>Pagado</small><b>{money(linkedReservation.paid)}</b></span><span><small>{isRefund ? 'Máximo a devolver' : 'Saldo máximo'}</small><b>{money(isRefund ? linkedReservation.paid : balance(linkedReservation))}</b></span></div>}
      {isInventory && <><label className="full"><span>Proveedor (opcional)</span><input value={draft.supplier} maxLength={100} onChange={event => onChange({...draft,supplier:event.target.value})} placeholder="Proveedor"/></label><label className="full"><span>Establecimiento (opcional)</span><input value={draft.place} maxLength={100} onChange={event => onChange({...draft,place:event.target.value})} placeholder="Lugar de compra"/></label></>}
      {isInventory ? <section className="invoice-items full">
        <header><div><span>PRODUCTO</span><span>CANTIDAD</span><span>UNIDAD</span><span>TOTAL</span><span></span></div></header>
        {draft.purchaseItems.map((item, index) => <div className="invoice-item" key={item.id}>
          <select aria-label={`Producto ${index + 1}`} value={item.product} onChange={event => updatePurchaseItem(item.id, { product: event.target.value, unit: inventoryUnits[event.target.value] ?? '' })}><option value="">Seleccionar producto…</option>{inventoryProducts.map(product => <option key={product}>{product}</option>)}</select>
          <input aria-label={`Cantidad ${index + 1}`} type="number" min="0" step="any" value={item.quantity} onChange={event => updatePurchaseItem(item.id, { quantity: event.target.value })} placeholder="0"/>
          <input className="invoice-unit" aria-label={`Unidad ${index + 1}`} value={item.unit} readOnly placeholder="Automática"/>
          <div className="invoice-line-total"><i>$</i><input aria-label={`Total ${index + 1}`} type="number" min="0" step="any" value={item.total} onChange={event => updatePurchaseItem(item.id, { total: event.target.value })} placeholder="0.00"/></div>
          <button type="button" disabled={draft.purchaseItems.length === 1} onClick={() => removePurchaseItem(item.id)} aria-label={`Quitar producto ${index + 1}`}><Trash2 size={14}/></button>
        </div>)}
        <footer><button type="button" onClick={() => onChange({ ...draft, purchaseItems: [...draft.purchaseItems, newPurchaseItem()] })}><Plus size={14}/> Añadir producto</button><div><span>TOTAL DE LA FACTURA</span><strong>{money(invoiceTotal)}</strong></div></footer>
      </section> : <label><span>Monto total</span><div className="amount-input"><i>$</i><input type="number" min="0" max={linkedReservation ? isRefund ? linkedReservation.paid : balance(linkedReservation) : undefined} value={draft.amount} onChange={event => onChange({ ...draft, amount: event.target.value, confirmedRefund:false })} placeholder="0.00"/></div></label>}
      <label className={isInventory ? 'full invoice-payment-method' : ''}><span>Método de pago {isInventory && 'de toda la factura'}</span><select value={draft.paymentMethod} onChange={event => onChange({ ...draft, paymentMethod: event.target.value as CashPaymentMethod, confirmedRefund:false })}>{methods.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="full"><span>Concepto / motivo</span><textarea value={draft.description} onChange={event => onChange({ ...draft, description: event.target.value })} placeholder={draft.type === 'Entrada' ? 'Ej. Pago restante de hospedaje' : 'Ej. Compra de insumos para desayunos'}/></label>
      {isRefund && <label className="full"><input style={{width:'auto',height:'auto',marginRight:8}} type="checkbox" checked={draft.confirmedRefund} onChange={event => onChange({...draft,confirmedRefund:event.target.checked})}/> Confirmo que ya devolví el dinero. Este registro no realiza una transferencia; reduce el monto pagado y registra la salida en Caja.</label>}
      {error && <div className="cash-form-error full"><AlertTriangle size={14}/>{error}</div>}
    </div>
    <footer><button onClick={onClose}>Cancelar</button><button className="primary-action" disabled={saving || !canWrite || (isRefund && (!linkedReservation || !draft.confirmedRefund))} onClick={onSave}>{saving ? 'Guardando…' : isRefund ? 'Registrar reembolso' : `Registrar ${draft.type.toLowerCase()}`}</button></footer>
  </section></div>
}

function MovementDetail({ movement, canAnnul, onClose, onAnnul }: { movement: CashMovement; canAnnul: boolean; onClose: () => void; onAnnul: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return <div className="drawer-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><aside className="drawer cash-detail">
    <header><div><span>DETALLE DEL MOVIMIENTO</span><h2>{movement.description}</h2><p>{movement.id}</p></div><button onClick={onClose} aria-label="Cerrar"><X size={18}/></button></header>
    <section className={`movement-amount ${movement.type.toLowerCase()}`}><span>{movement.type}</span><strong>{movement.type === 'Entrada' ? '+' : '−'} {money(movement.amount)}</strong><small className={movement.status === 'Anulado' ? 'annulled-label' : ''}>{movement.status}</small></section>
    <section className="drawer-section cash-detail-grid"><div><small>Fecha</small><b>{longDate(movement.date)} · {movement.time}</b></div><div><small>Método</small><b>{movement.paymentMethod}</b></div><div><small>Categoría</small><b>{movement.category}</b></div><div><small>Registrado por</small><b>{movement.createdBy}</b></div>{movement.reservationId && <div><small>Reserva</small><b>{movement.reservationId}</b></div>}{movement.tourId && <div><small>Tour</small><b>{movement.tourId}</b></div>}{movement.purchaseRequestId && <div><small>Solicitud original</small><b>{movement.purchaseRequestId}</b></div>}{movement.purchaseId && <div><small>ID de compra</small><b>{movement.purchaseId}</b></div>}</section>
    {Boolean(movement.purchaseItems?.length) && <section className="drawer-section purchase-detail"><span className="drawer-label">PRODUCTOS DE LA COMPRA</span><div className="purchase-detail-head"><span>Producto</span><span>Cantidad</span><span>Unidad</span><span>Total</span></div>{movement.purchaseItems?.map((item, index) => <div className="purchase-detail-row" key={`${item.product}-${index}`}><b>{item.product}</b><span>{item.quantity}</span><span>{item.unit}</span><strong>{money(item.total)}</strong></div>)}</section>}
    {movement.tourId && movement.status === 'Registrado' && <section className="annulment-note"><AlertTriangle size={15}/><p>Este movimiento se originó en Tours. Las correcciones se harán desde ese flujo para mantener Caja y el tour sincronizados.</p></section>}
    {movement.status === 'Anulado' && <section className="annulment-note"><AlertTriangle size={15}/><p>Anulado por {movement.annulledBy}. El registro se conserva para auditoría.</p></section>}
    <footer><button onClick={onClose}>Cerrar</button>{canAnnul && movement.status === 'Registrado' && !movement.tourId && !movement.reservationId && !movement.purchaseId && <><input aria-label="Motivo de anulación" maxLength={250} value={reason} onChange={event => setReason(event.target.value)} placeholder="Motivo opcional"/><button className="danger-action" onClick={() => { if (window.confirm('¿Anular este movimiento? Se excluirá de los saldos de Caja.')) onAnnul(reason.trim() || 'Anulación solicitada desde Caja') }}>Anular movimiento</button></>}</footer>
  </aside></div>
}
