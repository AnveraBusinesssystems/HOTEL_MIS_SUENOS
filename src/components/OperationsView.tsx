import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, BedDouble, CalendarDays, CheckCircle2, Clock3, Download, FileText, LogIn, LogOut,
  Mail, MapPinned, PackageOpen, Play, RefreshCw, Send, Sparkles, TrendingUp, UserRound, WalletCards, Wrench, X,
} from 'lucide-react'
import type {
  CashMovement, DailyOperationMetric, OperationDay, OperationTask, Reservation, Role, RoomAccessStatus, RoomIssueType, RoomState, StaffMember, StaffTimeEntry, TourBooking,
} from '../types'
import { longDate, money, number, percent, shortDate } from '../utils'
import { ToursView } from './ToursView'
import type { OperationEvent } from '../services/operationService'
import './RoomBoard.css'

const hotelDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}
const hotelTime = () => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Cancun', hour: '2-digit', minute: '2-digit' }).format(new Date())
// Each render uses Holbox's current date, including after midnight.

type OperationTab = 'Hoy' | 'Habitaciones' | 'Limpieza' | 'Tours' | 'Cierre diario'
type CleaningQueue = 'Salidas' | 'Limpieza' | 'Check'
type PriorityItem = {
  id: string
  roomNumber?: string
  level: 'Crítica' | 'Alta' | 'Normal'
  title: string
  text: string
  action: string
  reservation?: Reservation
  task?: OperationTask
}
type CleaningWorkItem = {
  roomNumber: string
  roomType: OperationTask['roomType']
  tasks: OperationTask[]
  section: CleaningQueue
  priority: OperationTask['priority']
}
type OperationMetric = { label: string; value: string | number; detail: string; icon: React.ReactNode }

type Props = {
  role: Role
  canWrite: boolean
  reservations: Reservation[]
  rooms: RoomState[]
  tasks: OperationTask[]
  days: OperationDay[]
  tours: TourBooking[]
  cashMovements: CashMovement[]
  staff: StaffMember[]
  staffTimeEntries: StaffTimeEntry[]
  dailyOperation: DailyOperationMetric[]
  onReservationsChange: (updater: (rows: Reservation[]) => Reservation[]) => void
  onPersistReservation: (reservationKey: string, changes: Partial<Reservation>) => Promise<Reservation>
  onRoomsChange: (updater: (rows: RoomState[]) => RoomState[]) => void
  onTasksChange: (updater: (rows: OperationTask[]) => OperationTask[]) => void
  onDaysChange: (updater: (rows: OperationDay[]) => OperationDay[]) => void
  onOperationEvent: (event: OperationEvent) => Promise<boolean>
  onToursChange: (updater: (rows: TourBooking[]) => TourBooking[]) => void
  onTourPayment: (tourId: string, kind: 'Cobro huésped' | 'Pago proveedor' | 'Pago recepción' | 'Pago hotel', amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', eventId: string) => Promise<boolean>
  onTourStatus: (tourId: string, status: TourBooking['status']) => Promise<boolean>
  onCashMovementsChange: (updater: (rows: CashMovement[]) => CashMovement[]) => void
  onNotify: (message: string) => void
}

const occupiedOn = (reservation: Reservation, date: string) => !['Cancelada', 'No show'].includes(reservation.status) && reservation.checkIn <= date && reservation.checkOut > date
const hasPendingIssue = (room: RoomState) => room.issues?.some(issue => issue.status === 'Pendiente') ?? false
const roomIsReady = (room?: RoomState) => !!room && room.occupancy === 'Libre' && room.cleaning === 'Limpia' && !hasPendingIssue(room)
const readyLabel = (room: RoomState) => room.occupancy === 'Bloqueada' ? 'Bloqueada' : hasPendingIssue(room) ? 'Con incidencia' : roomIsReady(room) ? 'Lista' : room.cleaning
const roomTone = (room: RoomState) => room.occupancy === 'Bloqueada' ? 'blocked' : hasPendingIssue(room) ? 'review' : room.cleaning === 'Limpia' ? 'ready' : room.cleaning === 'Sucia' ? 'dirty' : 'review'
const ROOM_ISSUE_OPTIONS: RoomIssueType[] = ['Falta control de TV', 'Falta control de A/C', 'Luces no funcionan', 'A/C no funciona bien', 'No hay llaves', 'Falta papel higiénico', 'Faltan toallas', 'Otro faltante o falla']
const allowedTabsFor = (role: Role): OperationTab[] => role === 'Limpieza' ? ['Limpieza', 'Habitaciones'] : role === 'Recepción' ? ['Hoy', 'Habitaciones', 'Tours', 'Cierre diario'] : ['Cocina', 'Alberca'].includes(role) ? ['Hoy'] : ['Hoy', 'Habitaciones', 'Limpieza', 'Tours', 'Cierre diario']
const canUpdateOperation = (role: Role) => ['Dueño', 'Gerencia', 'Administración', 'Recepción'].includes(role)
export function OperationsView(props: Props) {
  const TODAY = hotelDate()
  const { role, canWrite, reservations, rooms, tasks, days, tours, cashMovements, staff, staffTimeEntries, dailyOperation, onReservationsChange, onPersistReservation, onRoomsChange, onTasksChange, onDaysChange, onOperationEvent, onToursChange, onTourPayment, onTourStatus, onCashMovementsChange, onNotify } = props
  const allowedTabs = allowedTabsFor(role)
  const [tab, setTab] = useState<OperationTab>(allowedTabs[0])
  const [selectedDate, setSelectedDate] = useState(TODAY)
  const [departureBusy,setDepartureBusy]=useState(false)
  const departureLock=useRef(false)
  const dateStripRef = useRef<HTMLElement>(null)
  const liveRooms = rooms
  const hasOperationData = reservations.length > 0 || rooms.length > 0 || tasks.length > 0 || days.length > 0

  useEffect(() => {
    const nextTabs = allowedTabsFor(role)
    if (!nextTabs.includes(tab)) setTab(nextTabs[0])
  }, [role, tab])
  useEffect(() => {
    const container = dateStripRef.current
    const active = container?.querySelector<HTMLElement>('button.active')
    if (container && active) container.scrollLeft = active.offsetLeft - container.clientWidth / 2 + active.clientWidth / 2
  }, [selectedDate])

  const isLiveDate = selectedDate === TODAY
  const arrivals = reservations.filter(row => row.status === 'Confirmada' && (isLiveDate ? row.checkIn <= selectedDate && row.checkOut > selectedDate : row.checkIn === selectedDate))
  const departures = reservations.filter(row => isLiveDate ? row.status === 'Hospedado' && row.checkOut <= selectedDate : ['Confirmada', 'Hospedado'].includes(row.status) && row.checkOut === selectedDate)
  const stays = reservations.filter(row => occupiedOn(row, selectedDate) && (isLiveDate ? row.status === 'Hospedado' : true))
  const selectedTasks = tasks.filter(task => isLiveDate ? task.date <= selectedDate && task.status !== 'Terminada' : task.date === selectedDate)
  const pendingTasks = selectedTasks.filter(task => task.status !== 'Terminada')
  const readyRooms = liveRooms.filter(roomIsReady)
  const attentionRooms = liveRooms.filter(room => room.occupancy === 'Bloqueada' || room.occupancy === 'Salida prevista' || room.cleaning !== 'Limpia' || hasPendingIssue(room))

  const dayStrip = useMemo(() => days.map(day => {
    const active = reservations.filter(row => !['Cancelada', 'No show'].includes(row.status))
    const dayArrivals = active.filter(row => row.checkIn === day.date).length
    const dayDepartures = active.filter(row => row.checkOut === day.date).length
    const occupied = active.filter(row => occupiedOn(row, day.date)).length
    const calculated = dailyOperation.find(row => row.date === day.date)
    return { ...day, arrivals: calculated?.arrivals ?? dayArrivals, departures: calculated?.departures ?? dayDepartures, occupancy: calculated?.capacity ? calculated.occupied / calculated.capacity * 100 : occupied / 17 * 100, cleaningLoad: calculated?.departures ?? dayDepartures }
  }), [days, reservations, dailyOperation])

  const priorityCandidates: PriorityItem[] = [
    ...departures.map(reservation => ({ id: `exit-${reservation.id}`, roomNumber: reservation.roomNumber, level: 'Crítica' as const, title: `Confirmar salida · ${reservation.roomNumber}`, text: `${reservation.guestName}${reservation.checkOut < selectedDate ? ` tiene salida vencida desde ${shortDate(reservation.checkOut)}` : ' tiene salida programada hoy'}.`, action: 'Confirmar salida', reservation })),
    ...arrivals.filter(reservation => !reservation.roomNumber).map(reservation => ({ id: `assign-${reservation.id}`, level: 'Crítica' as const, title: 'Llegada sin habitación', text: `${reservation.guestName} ${reservation.checkIn < selectedDate ? `debía llegar el ${shortDate(reservation.checkIn)}` : 'llega hoy'} y todavía no tiene habitación.`, action: 'Abrir reserva', reservation })),
    ...arrivals.filter(reservation => reservation.roomNumber && !roomIsReady(liveRooms.find(room => room.roomNumber === reservation.roomNumber)!)).map(reservation => ({ id: `ready-${reservation.id}`, roomNumber: reservation.roomNumber, level: 'Alta' as const, title: `${reservation.roomNumber} no está lista`, text: `${reservation.guestName} ${reservation.checkIn < selectedDate ? `debía llegar el ${shortDate(reservation.checkIn)}` : 'llega hoy'}; la habitación requiere atención.`, action: 'Ver habitación', reservation })),
    ...pendingTasks.filter(task => task.priority !== 'Normal').map(task => ({ id: task.id, roomNumber: task.roomNumber, level: task.priority, title: `${task.type} · ${task.roomNumber}`, text: task.note, action: task.type === 'Revisión' ? 'Marcar lista' : 'Ver tarea', task })),
  ]
  const seenRooms = new Set<string>()
  const priorities = priorityCandidates.filter(item => !item.roomNumber || !seenRooms.has(item.roomNumber) && !!seenRooms.add(item.roomNumber)).slice(0, 7)

  const metrics: OperationMetric[] = isLiveDate ? [
    { label: 'Llegadas', value: arrivals.length, detail: `${arrivals.filter(row => !row.roomNumber).length} sin asignar`, icon: <LogIn size={14}/> },
    { label: 'Salidas pendientes', value: departures.length, detail: departures.some(row => row.checkOut < TODAY) ? 'Incluye salidas vencidas' : 'Por confirmar', icon: <LogOut size={14}/> },
    { label: 'Hospedados', value: stays.length, detail: 'En el hotel', icon: <UserRound size={14}/> },
    { label: 'Listas', value: readyRooms.length, detail: 'Libres y limpias', icon: <CheckCircle2 size={14}/> },
    { label: 'Atención', value: attentionRooms.length, detail: 'Limpieza, bloqueo o incidencia', icon: <AlertTriangle size={14}/> },
  ] : [
    { label: 'Llegadas', value: arrivals.length, detail: 'Programadas', icon: <LogIn size={14}/> },
    { label: 'Salidas', value: departures.length, detail: 'Programadas', icon: <LogOut size={14}/> },
    { label: 'Ocupadas', value: stays.length, detail: 'Noches proyectadas', icon: <UserRound size={14}/> },
    { label: 'Limpiezas', value: departures.length, detail: 'Carga prevista', icon: <Sparkles size={14}/> },
    { label: 'Disponibles', value: Math.max(0, 17 - stays.length), detail: 'Inventario estimado', icon: <BedDouble size={14}/> },
  ]
  const displayMetrics = hasOperationData ? metrics : metrics.map(metric => ({ ...metric, value: '—', detail: 'Sin datos' }))

  const confirmDeparture = async (reservation: Reservation) => {
    if(!canWrite||departureLock.current)return
    departureLock.current=true;setDepartureBusy(true)
    try {
      const saved = await onPersistReservation(reservation.subReservationId, { status: 'Salida' })
      onReservationsChange(rows => rows.map(row =>
        row.subReservationId === reservation.subReservationId ? saved : row))
      onNotify('Salida confirmada. Habitaciones asignadas marcadas como sucias.')
    } catch (error) {
      console.warn('No se pudo confirmar la salida.', error)
      onNotify(error instanceof Error ? error.message : 'No se pudo guardar la salida en Google Sheets')
    } finally {departureLock.current=false;setDepartureBusy(false)}
  }
  const runPriorityAction = (item: PriorityItem) => {
    if (!isLiveDate) return
    if (item.reservation && item.action === 'Confirmar salida') { void confirmDeparture(item.reservation); return }
    if (item.reservation && !item.reservation.roomNumber) return onNotify(`Abre ${item.reservation.id} desde el módulo Reservas para asignar habitación`)
    if (item.roomNumber) { setTab(item.task && allowedTabs.includes('Limpieza') ? 'Limpieza' : 'Habitaciones'); setSelectedDate(TODAY) }
  }
  const chooseTab = (next: OperationTab) => { setTab(next); if (next === 'Habitaciones' || next === 'Limpieza') setSelectedDate(TODAY) }

  return <div className="page operations-page">
    <section className="page-heading operation-heading"><div><p className="eyebrow">OPERACIÓN DIARIA</p><h1>Operación</h1></div><div className="operation-day-state"><span>HMS_IW</span><strong>{canWrite ? 'Conectado' : 'Consulta pendiente'}</strong><small>{longDate(selectedDate)}</small></div></section>

    {(tab === 'Hoy' || tab === 'Tours') && <section className="operation-date-strip" ref={dateStripRef}>{dayStrip.map(day => <button key={day.date} className={`${day.date === selectedDate ? 'active' : ''} ${day.date === TODAY ? 'today' : ''}`} onClick={() => setSelectedDate(day.date)}><span>{shortDate(day.date)}</span><b>{number(day.occupancy, 0)}%</b><small>{day.arrivals} lleg. · {day.departures} sal.</small><em>{day.cleaningLoad} limp.</em></button>)}</section>}

    <section className="operation-controls"><div className="operation-tabs">{allowedTabs.map(item => <button key={item} className={tab === item ? 'active' : ''} onClick={() => chooseTab(item)}>{item === 'Hoy' ? <CalendarDays size={15}/> : item === 'Habitaciones' ? <BedDouble size={15}/> : item === 'Tours' ? <MapPinned size={15}/> : item === 'Cierre diario' ? <FileText size={15}/> : <Sparkles size={15}/>} {item === 'Hoy' ? 'Control de hoy' : item}</button>)}</div><div className="day-actions">{(tab === 'Hoy' || tab === 'Tours') && !isLiveDate && <button onClick={() => setSelectedDate(TODAY)}><CalendarDays size={14}/>Volver a hoy</button>}</div></section>

    {tab === 'Hoy' && <TodayView date={selectedDate} isLive={isLiveDate} metrics={displayMetrics} arrivals={arrivals} departures={departures} stays={stays} priorities={priorities} canConfirm={canWrite&&!departureBusy} onPriority={runPriorityAction}/>}
    {(tab === 'Habitaciones' || tab === 'Limpieza') && <RoomBoard role={role} rooms={liveRooms} reservations={reservations} canWrite={canWrite} onOperationEvent={onOperationEvent} onNotify={onNotify}/>}
    {tab === 'Tours' && <ToursView
      role={role} date={selectedDate} tours={tours} reservations={reservations} cashMovements={cashMovements}
      canWrite={false} onTourPayment={onTourPayment} onTourStatus={onTourStatus} onToursChange={onToursChange} onCashMovementsChange={onCashMovementsChange} onNotify={onNotify}
    />}
    {tab === 'Cierre diario' && <DailyCloseView
      role={role} reservations={reservations} rooms={liveRooms} cashMovements={cashMovements}
      staff={staff} staffTimeEntries={staffTimeEntries} dailyOperation={dailyOperation} onNotify={onNotify}
    />}
  </div>
}

const addDays = (date: string, amount: number) => {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + amount)
  return value.toISOString().slice(0, 10)
}

function DailyCloseView({ role, reservations, rooms, cashMovements, staff, staffTimeEntries, dailyOperation, onNotify }: {
  role: Role
  reservations: Reservation[]
  rooms: RoomState[]
  cashMovements: CashMovement[]
  staff: StaffMember[]
  staffTimeEntries: StaffTimeEntry[]
  dailyOperation: DailyOperationMetric[]
  onNotify: (message: string) => void
}) {
  const TODAY = hotelDate()
  const [notes, setNotes] = useState('')
  const cashOnly = role === 'Gerencia'
  const visibleCash = cashOnly ? cashMovements.filter(item => item.paymentMethod === 'Efectivo') : cashMovements
  const activeCash = visibleCash.filter(item => item.date === TODAY && item.status !== 'Anulado')
  const cashIn = activeCash.filter(item => item.type === 'Entrada').reduce((sum, item) => sum + item.amount, 0)
  const cashOut = activeCash.filter(item => item.type === 'Salida').reduce((sum, item) => sum + item.amount, 0)
  const occupied = reservations.filter(item => occupiedOn(item, TODAY))
  const todayOperation = dailyOperation.find(row => row.date === TODAY)
  const createdToday = reservations.filter(item => item.createdAt.startsWith(TODAY)).length
  const attendance = staffTimeEntries.filter(item => item.date === TODAY)
  const staffNames = attendance.map(entry => staff.find(employee => employee.id === entry.employeeId)?.name).filter(Boolean)
  const hasReservations = reservations.length > 0 || dailyOperation.length > 0
  const hasRooms = rooms.length > 0
  const hasCash = visibleCash.length > 0
  const hasAttendance = staffTimeEntries.length > 0
  const canSend = ['Dueño', 'Gerencia', 'Administración', 'Recepción'].includes(role)
  const forecast = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(TODAY, index + 1)
    const active = reservations.filter(item => occupiedOn(item, date))
    const daily = dailyOperation.find(row => row.date === date)
    const revenue = daily?.revenue ?? null
    return {
      date,
      occupied: daily?.occupied ?? active.length,
      capacity: daily?.capacity ?? 17,
      arrivals: daily?.arrivals ?? reservations.filter(item => !['Cancelada', 'No show'].includes(item.status) && item.checkIn === date).length,
      departures: daily?.departures ?? reservations.filter(item => !['Cancelada', 'No show'].includes(item.status) && item.checkOut === date).length,
      adr: daily?.adr ?? (revenue != null && active.length ? revenue / active.length : null),
      revpar: daily?.revpar ?? (revenue != null ? revenue / 17 : null),
    }
  })
  const averageForecastOccupancy = forecast.reduce((sum, day) => sum + (day.capacity ? day.occupied / day.capacity * 100 : 0), 0) / forecast.length
  const downloadPdf = () => {
    const originalTitle = document.title
    document.title = `Cierre diario ${TODAY} - Hotel Mis Sueños`
    window.addEventListener('afterprint', () => { document.title = originalTitle }, { once: true })
    window.print()
  }
  const sendUnavailable = () => onNotify('El envío por correo se habilitará al conectar Apps Script')

  return <section className="daily-close-view">
    <div className="daily-close-hero">
      <div><p className="eyebrow">CIERRE DE {shortDate(TODAY)}</p><h2>Reporte diario</h2><p>Revisa la operación completa, agrega observaciones y envía una copia permanente del cierre.</p></div>
      <div className="daily-close-state"><span>ESTADO</span><strong>Pendiente</strong><small>Sin enviar</small></div>
      <div className="daily-print-meta"><span>Hotel Mis Sueños Holbox</span><span>Preparado por: {role}</span><span>Generado: {longDate(TODAY)} · {hotelTime()}</span></div>
    </div>

    <div className="daily-close-metrics">
      <article><span><WalletCards size={14}/>{cashOnly ? 'Entradas en efectivo' : 'Entradas'}</span><strong className="positive">{hasCash ? money(cashIn) : '—'}</strong><small>{hasCash ? `${activeCash.filter(item => item.type === 'Entrada').length} movimientos` : 'Sin datos'}</small></article>
      <article><span><WalletCards size={14}/>{cashOnly ? 'Salidas en efectivo' : 'Salidas'}</span><strong className="negative">{hasCash ? money(cashOut) : '—'}</strong><small>{hasCash ? `${activeCash.filter(item => item.type === 'Salida').length} movimientos` : 'Sin datos'}</small></article>
      <article><span><TrendingUp size={14}/>{cashOnly ? 'Neto en efectivo' : 'Neto'}</span><strong>{hasCash ? money(cashIn - cashOut) : '—'}</strong><small>Resultado de caja</small></article>
      <article><span><UserRound size={14}/>Personal</span><strong>{hasAttendance ? attendance.length : '—'}</strong><small>{hasAttendance ? staffNames.join(', ') || 'Asistencia registrada' : 'Sin asistencia registrada'}</small></article>
      <article><span><BedDouble size={14}/>Ocupados</span><strong>{hasRooms || hasReservations ? todayOperation?.occupied ?? occupied.length : '—'}</strong><small>{hasReservations ? `${percent(todayOperation?.capacity ? todayOperation.occupied / todayOperation.capacity * 100 : occupied.length / 17 * 100)} ocupación` : 'Sin datos'}</small></article>
      <article><span><CalendarDays size={14}/>Reservas hoy</span><strong>{hasReservations ? createdToday : '—'}</strong><small>Reservas creadas</small></article>
      <article><span><X size={14}/>Canceladas hoy</span><strong>—</strong><small>Requiere historial de eventos</small></article>
      <article><span><TrendingUp size={14}/>ADR / RevPAR</span><strong>{todayOperation ? `${money(todayOperation.adr)} / ${money(todayOperation.revpar)}` : '—'}</strong><small>Ingreso de habitaciones estimado</small></article>
    </div>

    <div className="daily-owner-summary"><span><TrendingUp size={15}/>LECTURA PARA DIRECCIÓN</span><p>{hasCash || hasReservations || hasAttendance ? <>El cierre registra un neto de <b>{hasCash ? money(cashIn - cashOut) : '—'}</b>, una ocupación actual de <b>{hasReservations ? percent(todayOperation?.capacity ? todayOperation.occupied / todayOperation.capacity * 100 : occupied.length / 17 * 100) : '—'}</b> y una ocupación promedio prevista de <b>{hasReservations ? percent(averageForecastOccupancy) : '—'}</b> para los próximos siete días.</> : <>La lectura ejecutiva aparecerá automáticamente cuando existan movimientos, reservas y asistencia del día.</>}</p></div>

    <div className="daily-close-grid">
      <article className="panel daily-forecast">
        <header><div><span>PRONÓSTICO</span><h2>Cómo se ven los siguientes 7 días</h2></div><span className="data-state">ESTIMACIÓN</span></header>
        <div className="table-scroll"><table><thead><tr><th>Fecha</th><th>Ocupación</th><th>Llegadas</th><th>Salidas</th><th>ADR</th><th>RevPAR</th></tr></thead><tbody>{forecast.map(day => <tr key={day.date}><td><b>{shortDate(day.date)}</b><small>{longDate(day.date).split(',')[0]}</small></td><td>{day.capacity ? `${day.occupied}/${day.capacity} · ${percent(day.occupied / day.capacity * 100, 0)}` : '—'}</td><td>{hasReservations ? day.arrivals : '—'}</td><td>{hasReservations ? day.departures : '—'}</td><td>{day.adr != null && day.occupied ? money(day.adr) : '—'}</td><td>{day.revpar != null && day.occupied ? money(day.revpar) : '—'}</td></tr>)}</tbody></table></div>
      </article>

      <aside className="panel daily-send-panel">
        <header><div><span>ENTREGA</span><h2>Preparar y enviar</h2></div><Mail size={17}/></header>
        <div className="daily-recipient"><span>DESTINATARIO PRINCIPAL</span><strong>newrduenas14@gmail.com</strong><small>Configurado para todos los cierres diarios</small></div>
        <label><span>Observaciones del día</span><textarea value={notes} onChange={event => setNotes(event.target.value)} placeholder="Pendientes, incidencias o información importante…"/></label>
        <div className="daily-print-notes"><span>OBSERVACIONES DEL DÍA</span><p>{notes.trim() || 'Sin observaciones.'}</p></div>
        <div className="daily-send-actions"><button onClick={downloadPdf}><Download size={14}/>Guardar como PDF</button><button className="primary-action" disabled={!canSend} onClick={sendUnavailable}><Send size={14}/>Enviar cierre diario</button></div>
        <p><CheckCircle2 size={13}/>El reporte quedará registrado con usuario, fecha, hora y versión.</p>
      </aside>
    </div>

    <article className="panel daily-close-history"><header><div><span>HISTORIAL</span><h2>Cierres enviados</h2></div><button onClick={() => onNotify('El historial aparecerá al conectar REPORTES_DIARIOS')}>Ver todos</button></header><div className="daily-history-empty"><FileText size={25}/><b>Todavía no hay reportes enviados</b><span>Los cierres aparecerán aquí después de conectar Apps Script.</span></div></article>
  </section>
}

function TodayView({ date, isLive, metrics, arrivals, departures, stays, priorities, canConfirm, onPriority }: { date: string; isLive: boolean; metrics: OperationMetric[]; arrivals: Reservation[]; departures: Reservation[]; stays: Reservation[]; priorities: PriorityItem[]; canConfirm:boolean; onPriority: (item: PriorityItem) => void }) {
  return <section className="operation-section">
    <div className="operation-summary">{metrics.map(metric => <article key={metric.label}><span>{metric.icon}{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>)}</div>
    <div className="operation-main-grid">
      <article className="panel priority-panel"><header><div><span>{isLive ? 'QUÉ SIGUE' : 'PUNTOS DE ATENCIÓN'}</span><h2>{priorities.length ? `${priorities.length} ${priorities.length === 1 ? 'prioridad' : 'prioridades'}` : 'Operación bajo control'}</h2></div><span className="data-state">{isLive ? 'AUTOMÁTICO' : 'SOLO LECTURA'}</span></header><div className="priority-list">{priorities.map(item => <div key={item.id} className={`priority-item ${item.level.toLowerCase()}`}><span className="priority-icon"><AlertTriangle size={15}/></span><div><b>{item.title}</b><p>{item.text}</p></div><button disabled={!isLive||(item.action==='Confirmar salida'&&!canConfirm)} onClick={() => onPriority(item)}>{isLive ? item.action : 'Informativo'}</button></div>)}{!priorities.length && <div className="all-clear"><CheckCircle2 size={22}/><b>Sin pendientes críticos</b><span>No hay acciones urgentes para esta fecha.</span></div>}</div></article>
      <DayAgenda date={date} arrivals={arrivals} departures={departures} stays={stays}/>
    </div>
  </section>
}

function DayAgenda({ date, arrivals, departures, stays }: { date: string; arrivals: Reservation[]; departures: Reservation[]; stays: Reservation[] }) {
  const groups = [{ title: 'Llegadas', icon: <LogIn size={14}/>, rows: arrivals }, { title: 'Salidas', icon: <LogOut size={14}/>, rows: departures }, { title: 'En casa', icon: <UserRound size={14}/>, rows: stays }]
  return <article className="panel day-agenda"><header><div><span>AGENDA</span><h2>{shortDate(date)}</h2></div><b>{arrivals.length + departures.length}</b></header><div>{groups.map(group => <section key={group.title} className="agenda-group"><h3>{group.icon}{group.title}<b>{group.rows.length}</b></h3>{group.rows.map(row => <div className="agenda-row" key={`${group.title}-${row.id}`}><div><b>{row.roomNumber ?? 'Sin asignar'}</b><span>{row.guestName}</span></div><small>{row.status}</small></div>)}{!group.rows.length && <p>Sin movimientos</p>}</section>)}</div></article>
}


function RoomBoard({role,rooms,reservations,canWrite,onOperationEvent,onNotify}: Pick<Props,'role'|'rooms'|'reservations'|'canWrite'|'onOperationEvent'|'onNotify'>) {
  const today=hotelDate()
  const [filter,setFilter]=useState<'Todas'|'Sucia'|'Requiere limpieza'|'Limpia'|'Incidencias'>('Todas')
  const [busy,setBusy]=useState(false)
  const lock=useRef(false)
  const [report,setReport]=useState<string>()
  const [issueType,setIssueType]=useState<RoomIssueType>('Falta control de TV')
  const [note,setNote]=useState('')
  const [error,setError]=useState('')
  const states=[{label:'Sucia',action:'Marcar sucia'},{label:'Requiere limpieza',action:'Limpieza solicitada'},{label:'Limpia',action:'Marcar limpia'}] as const
  const arrival=(room:RoomState)=>reservations.find(r=>r.subReservationId===room.nextReservationId)
  const order=(r:RoomState)=>(r.cleaning==='Sucia'?0:r.cleaning==='Requiere limpieza'?10:20)+(arrival(r)?.checkIn===today?0:1)
  const visible=rooms.filter(r=>filter==='Todas'||(filter==='Incidencias'?hasPendingIssue(r):r.cleaning===filter)).sort((a,b)=>order(a)-order(b)||a.roomNumber.localeCompare(b.roomNumber,undefined,{numeric:true}))
  const send=async(roomNumber:string,actionType:OperationEvent['actionType'],work='',note='',issueId?:string)=>{
    if(!canWrite||lock.current)return false
    lock.current=true;setBusy(true);setError('')
    try{
      const ok=await onOperationEvent({roomNumber,actionType,work,note,issueId,worker:role,eventId:'HMS-OP-'+crypto.randomUUID()})
      if(ok)onNotify(roomNumber+': cambio registrado')
      else setError('No se pudo confirmar el cambio. Actualiza los datos antes de repetir.')
      return ok
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar el cambio.');return false}
    finally{lock.current=false;setBusy(false)}
  }
  return <section className="simple-room-section">
    <div className="simple-room-heading"><h2>Habitaciones ({rooms.length})</h2><div className="simple-room-filters" aria-label="Filtrar habitaciones">{(['Todas','Sucia','Requiere limpieza','Limpia','Incidencias'] as const).map(f=><button type="button" key={f} className={filter===f?'selected':''} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f} <b>{f==='Todas'?rooms.length:rooms.filter(r=>f==='Incidencias'?hasPendingIssue(r):r.cleaning===f).length}</b></button>)}</div></div>
    {error&&<div role="alert" className="simple-room-alert">{error}</div>}
    {!canWrite&&<div role="status" className="simple-room-alert">Actualiza la conexión para registrar cambios.</div>}
    <div className="simple-room-grid">{visible.map(room=>{
      const next=arrival(room),issues=room.issues?.filter(i=>i.status==='Pendiente')??[]
      return <article className={'simple-room-card '+roomTone(room)} key={room.roomNumber}>
        <header><div><h3>{room.roomNumber}</h3><span>{room.occupancy}{next?.checkIn===today?' · Llegada hoy':''}</span></div><strong className={'simple-room-status '+roomTone(room)}>{roomIsReady(room)?'Lista':room.cleaning}</strong></header>
        <div className="simple-room-actions">{states.map(({label,action})=><button type="button" key={label} className={'state-'+action.replaceAll(' ','-').toLowerCase()+(room.cleaning===label?' selected':'')} aria-pressed={room.cleaning===label} disabled={busy||!canWrite} onClick={()=>void send(room.roomNumber,action)}>{label}</button>)}</div>
        {issues.length>0&&<div className="simple-room-issues">{issues.map(issue=><div key={issue.id}><span><AlertTriangle size={15}/><span>{issue.type}{issue.note&&issue.note!==issue.type?<small>{issue.note}</small>:null}</span></span>{['Dueño','Gerencia'].includes(role)&&<button disabled={busy||!canWrite} onClick={()=>void send(room.roomNumber,'Incidencia resuelta','','',issue.id)}>Resolver</button>}</div>)}</div>}
        <button className="simple-report" type="button" disabled={busy||!canWrite} onClick={()=>{setReport(room.roomNumber);setIssueType('Falta control de TV');setNote('')}}><Wrench size={16}/> Reportar problema</button>
      </article>
    })}</div>
    {!visible.length&&<p role="status">{rooms.length?'No hay habitaciones con este filtro.':'No hay datos de habitaciones.'}</p>}
    {report&&<div className="room-issue-backdrop"><section className="simple-room-dialog room-issue-dialog" role="dialog" aria-modal="true" aria-label={'Reportar problema '+report}>
      <header><h2>Problema · {report}</h2><button disabled={busy} onClick={()=>setReport(undefined)} aria-label="Cerrar"><X size={18}/></button></header>
      <div className="issue-options">{ROOM_ISSUE_OPTIONS.map(type=><button className={issueType===type?'selected':''} aria-pressed={issueType===type} onClick={()=>setIssueType(type)} key={type}>{type}</button>)}</div>
      <label>Detalle (opcional)<textarea maxLength={500} rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="Describe el problema"/></label>
      {error&&<p role="alert">{error}</p>}
      <footer><button disabled={busy} onClick={()=>setReport(undefined)}>Cancelar</button><button className="primary-action" disabled={busy||!canWrite} onClick={async()=>{if(await send(report,'Incidencia reportada',issueType,note))setReport(undefined)}}>{busy?'Guardando…':'Reportar'}</button></footer>
    </section></div>}
  </section>
}
