import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, BedDouble, CalendarDays, CheckCircle2, LogIn, LogOut,
  MapPinned, Sparkles, UserRound, Wrench, X,
} from 'lucide-react'
import type {
  CashMovement, DailyOperationMetric, OperationDay, OperationTask, Reservation, Role, RoomIssueType, RoomState, TourBooking,
} from '../types'
import { longDate, number, shortDate } from '../utils'
import { ToursView } from './ToursView'
import type { OperationEvent } from '../services/operationService'
import './RoomBoard.css'

const hotelDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}
// Each render uses Holbox's current date, including after midnight.

type OperationTab = 'Hoy' | 'Habitaciones' | 'Limpieza' | 'Tours'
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
const allowedTabsFor = (role: Role): OperationTab[] => role === 'Limpieza' ? ['Limpieza', 'Habitaciones'] : role === 'Recepción' ? ['Hoy', 'Habitaciones', 'Tours'] : ['Cocina', 'Alberca'].includes(role) ? ['Hoy'] : ['Hoy', 'Habitaciones', 'Limpieza', 'Tours']
const canUpdateOperation = (role: Role) => ['Dueño', 'Gerencia', 'Administración', 'Recepción'].includes(role)
export function OperationsView(props: Props) {
  const TODAY = hotelDate()
  const { role, canWrite, reservations, rooms, tasks, days, tours, cashMovements, dailyOperation, onReservationsChange, onPersistReservation, onRoomsChange, onTasksChange, onDaysChange, onOperationEvent, onToursChange, onTourPayment, onTourStatus, onCashMovementsChange, onNotify } = props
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

    <section className="operation-controls"><div className="operation-tabs">{allowedTabs.map(item => <button key={item} className={tab === item ? 'active' : ''} onClick={() => chooseTab(item)}>{item === 'Hoy' ? <CalendarDays size={15}/> : item === 'Habitaciones' ? <BedDouble size={15}/> : item === 'Tours' ? <MapPinned size={15}/> : <Sparkles size={15}/>} {item === 'Hoy' ? 'Control de hoy' : item}</button>)}</div><div className="day-actions">{(tab === 'Hoy' || tab === 'Tours') && !isLiveDate && <button onClick={() => setSelectedDate(TODAY)}><CalendarDays size={14}/>Volver a hoy</button>}</div></section>

    {tab === 'Hoy' && <TodayView date={selectedDate} isLive={isLiveDate} metrics={displayMetrics} arrivals={arrivals} departures={departures} stays={stays} priorities={priorities} canConfirm={canWrite&&!departureBusy} onPriority={runPriorityAction}/>}
    {(tab === 'Habitaciones' || tab === 'Limpieza') && <RoomBoard role={role} rooms={liveRooms} reservations={reservations} canWrite={canWrite} onOperationEvent={onOperationEvent} onNotify={onNotify}/>}
    {tab === 'Tours' && <ToursView
      role={role} date={selectedDate} tours={tours} reservations={reservations} cashMovements={cashMovements}
      canWrite={false} onTourPayment={onTourPayment} onTourStatus={onTourStatus} onToursChange={onToursChange} onCashMovementsChange={onCashMovementsChange} onNotify={onNotify}
    />}

  </div>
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
