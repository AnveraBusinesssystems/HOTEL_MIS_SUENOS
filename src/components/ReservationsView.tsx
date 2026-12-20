import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, BedDouble, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight,
  CircleDollarSign, Cloud, List, LogIn, LogOut, Search, Sparkles, UserRound, X,
} from 'lucide-react'
import type { Reservation, ReservationStatus, RoomCode } from '../types'
import { roomNumbers } from '../data/hotelConfig'
import { longDate, money, shortDate } from '../utils'

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const ACTIVE_STATUSES: ReservationStatus[] = ['Confirmada', 'Hospedado']
type Props = {
  reservations: Reservation[]
  onChange: (updater: (rows: Reservation[]) => Reservation[]) => void
  onPersist?: (reservationKey: string, changes: Partial<Reservation>) => Promise<Reservation>
  onPayment?: (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string) => Promise<Reservation>
  onRequestCleaning?: (roomNumber: string) => Promise<boolean>
  onNotify: (message: string) => void
}

const paymentState = (reservation: Reservation) => reservation.paymentKnown === false ? 'Sin registro' : reservation.paid <= 0
  ? 'Pendiente' : reservation.paid >= reservation.total ? 'Pagada' : 'Parcial'

const nights = (reservation: Reservation) => Math.max(1, Math.round((new Date(`${reservation.checkOut}T12:00:00`).getTime() - new Date(`${reservation.checkIn}T12:00:00`).getTime()) / 86400000))
const isoDate = (date: Date) => date.toISOString().slice(0, 10)
const shiftDate = (date: string, amount: number) => {
  const shifted = new Date(`${date}T12:00:00`)
  shifted.setDate(shifted.getDate() + amount)
  return isoDate(shifted)
}
const calendarLabel = (date: string) => new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`)).replace('.', '').toUpperCase()

export function ReservationsView({ reservations, onChange, onPersist, onPayment, onRequestCleaning, onNotify }: Props) {
  const [selectedKey, setSelectedKey] = useState<string>()
  const [view, setView] = useState<'Calendario' | 'Lista'>('Calendario')
  const [calendarStart, setCalendarStart] = useState(TODAY)
  const [calendarLength, setCalendarLength] = useState(14)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'Todas' | ReservationStatus>('Todas')
  const [roomType, setRoomType] = useState<'Todas' | RoomCode>('Todas')
  const [payment, setPayment] = useState<'Todos' | 'Pagada' | 'Parcial' | 'Pendiente'>('Todos')
  const [from, setFrom] = useState(TODAY)
  const [to, setTo] = useState(() => shiftDate(TODAY, 14))
  const [lastSync, setLastSync] = useState('Sin sincronizar')
  const hasReservations = reservations.length > 0

  useEffect(() => {
    if (hasReservations) {
      setLastSync(new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace('.', ''))
    }
  }, [hasReservations])

  const baseFiltered = useMemo(() => reservations.filter(reservation => {
    const normalizedQuery = query.trim().toLowerCase()
    const matchesQuery = !normalizedQuery || [reservation.id, reservation.subReservationId, reservation.guestName, reservation.roomNumber ?? '', reservation.phone].some(value => value.toLowerCase().includes(normalizedQuery))
    return matchesQuery && (status === 'Todas' || reservation.status === status) && (roomType === 'Todas' || reservation.roomType === roomType) && (payment === 'Todos' || paymentState(reservation) === payment)
  }), [payment, query, reservations, roomType, status])
  const filtered = useMemo(() => baseFiltered.filter(reservation => reservation.checkOut >= from && reservation.checkIn <= to), [baseFiltered, from, to])
  const calendarDates = useMemo(() => Array.from({ length: calendarLength }, (_, index) => shiftDate(calendarStart, index)), [calendarLength, calendarStart])
  const calendarReservations = useMemo(() => baseFiltered.filter(reservation => reservation.status !== 'Cancelada' && reservation.status !== 'No show' && reservation.checkOut > calendarDates[0] && reservation.checkIn < shiftDate(calendarDates.at(-1)!, 1)), [baseFiltered, calendarDates])

  const selected = reservations.find(reservation => reservation.subReservationId === selectedKey)
  const arrivals = reservations.filter(row => row.checkIn === TODAY && row.status === 'Confirmada').length
  const departures = reservations.filter(row => row.checkOut === TODAY && row.status === 'Hospedado').length
  const inHouse = reservations.filter(row => row.status === 'Hospedado').length
  const future = reservations.filter(row => row.checkIn > TODAY && row.status === 'Confirmada').length
  const balanceKnown = reservations.filter(row => ACTIVE_STATUSES.includes(row.status) && row.paymentKnown !== false)
  const balance = balanceKnown.reduce((sum, row) => sum + Math.max(0, row.total - row.paid), 0)
  const attention = reservations.filter(row => ACTIVE_STATUSES.includes(row.status) && (!row.roomNumber || row.paymentKnown === false || row.total > row.paid)).length

  const registerPayment = async (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string) => {
    if (!onPayment) {
      onNotify('El registro de pagos requiere conexión a HMS_IW')
      return false
    }
    try {
      const saved = await onPayment(reservationKey, amount, method, paymentId)
      onChange(rows => rows.map(row => row.subReservationId === reservationKey ? saved : row))
      onNotify('Pago registrado en RESERVAS y MOVIMIENTOS_CAJA')
      return true
    } catch (error) {
      console.warn('No fue posible registrar el pago.', error)
      onNotify(error instanceof Error ? error.message : 'No se confirmó el pago; revisa la conexión')
      return false
    }
  }

  const updateReservation = async (reservationKey: string, changes: Partial<Reservation>, message: string) => {
    if (!onPersist) { onNotify('Conexión de Reservas no disponible; nada se guardó'); return }
    try {
      const saved = await onPersist(reservationKey, changes)
      onChange(rows => rows.map(row => row.subReservationId === reservationKey ? saved : row))
      onNotify(`${message}. Google Sheets actualizado`)
    } catch (error) {
      console.warn('No fue posible actualizar la reserva.', error)
      onNotify(error instanceof Error ? error.message : 'No fue posible guardar el cambio en Google Sheets')
    }
  }

  const requestCleaning = async (reservation: Reservation) => {
    if (!reservation.roomNumber || !onRequestCleaning) {
      onNotify('La solicitud de limpieza se habilitará al migrar Operación diaria')
      return
    }
    const ok = await onRequestCleaning(reservation.roomNumber)
    onNotify(ok ? `Limpieza registrada para ${reservation.roomNumber}` : 'No se confirmó la solicitud de limpieza')
  }

  return <div className="page reservations-page">
    <section className="page-heading reservation-heading">
      <div><p className="eyebrow">OPERACIÓN DE HOSPEDAJE</p><h1>Reservas</h1><p>Llegadas, salidas, asignación y saldos desde una sola vista.</p></div>
      <div className="sync-cluster"><div><span>Última sincronización</span><b>{lastSync}</b><small>Google Sheets · Lectura de reservas</small></div><button className="cloudbeds-action" disabled title="Cloudbeds todavía no tiene conexión"><Cloud size={15}/> Cloudbeds pendiente</button></div>
    </section>

    <section className="reservation-summary">
      <article><span><LogIn size={14}/> Llegadas hoy</span><strong>{hasReservations ? arrivals : '—'}</strong><small>{hasReservations ? arrivals ? 'Revisar habitación y saldo' : 'Sin llegadas pendientes' : 'Sin datos'}</small></article>
      <article><span><LogOut size={14}/> Salidas hoy</span><strong>{hasReservations ? departures : '—'}</strong><small>{hasReservations ? 'Check-out antes de 11:00' : 'Sin datos'}</small></article>
      <article><span><UserRound size={14}/> Hospedados</span><strong>{hasReservations ? inHouse : '—'}</strong><small>{hasReservations ? 'Actualmente en el hotel' : 'Sin datos'}</small></article>
      <article><span><BedDouble size={14}/> Próximas</span><strong>{hasReservations ? future : '—'}</strong><small>{hasReservations ? 'Después de hoy' : 'Sin datos'}</small></article>
      <article className={balance > 0 ? 'summary-warning' : ''}><span><CircleDollarSign size={14}/> Saldo pendiente</span><strong>{balanceKnown.length ? money(balance) : '—'}</strong><small>{hasReservations ? `${attention} reservas requieren atención; saldos sin registro excluidos` : 'Sin datos'}</small></article>
    </section>

    <section className="reservation-viewbar">
      <div className="view-switch"><button className={view === 'Calendario' ? 'active' : ''} onClick={() => setView('Calendario')}><CalendarDays size={15}/> Calendario</button><button className={view === 'Lista' ? 'active' : ''} onClick={() => setView('Lista')}><List size={15}/> Lista</button></div>
      {view === 'Calendario' && <div className="calendar-navigation"><button onClick={() => setCalendarStart(shiftDate(calendarStart, -7))} aria-label="Semana anterior"><ChevronLeft size={15}/></button><button onClick={() => setCalendarStart(TODAY)}>Hoy</button><button onClick={() => setCalendarStart(shiftDate(calendarStart, 7))} aria-label="Semana siguiente"><ChevronRight size={15}/></button><strong>{shortDate(calendarDates[0])} — {shortDate(calendarDates.at(-1)!)}</strong><select aria-label="Días visibles" value={calendarLength} onChange={event => setCalendarLength(Number(event.target.value))}><option value="7">7 días</option><option value="14">14 días</option><option value="21">21 días</option></select></div>}
    </section>

    <section className={`reservation-toolbar ${view === 'Calendario' ? 'calendar-mode' : ''}`}>
      <label className="reservation-search"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Huésped, folio, habitación o teléfono"/></label>
      {view === 'Lista' && <><label>Desde<input type="date" value={from} onChange={event => setFrom(event.target.value)}/></label><label>Hasta<input type="date" value={to} onChange={event => setTo(event.target.value)}/></label></>}
      <label>Estado<select value={status} onChange={event => setStatus(event.target.value as 'Todas' | ReservationStatus)}><option>Todas</option><option>Confirmada</option><option>Hospedado</option><option>Salida</option><option>Cancelada</option><option>No show</option></select></label>
      <label>Tipo<select value={roomType} onChange={event => setRoomType(event.target.value as 'Todas' | RoomCode)}><option>Todas</option><option>NAY</option><option>NA</option><option>CHA</option><option>KAA</option><option>MUU</option></select></label>
      <label>Pago<select value={payment} onChange={event => setPayment(event.target.value as typeof payment)}><option>Todos</option><option>Pagada</option><option>Parcial</option><option>Pendiente</option></select></label>
    </section>

    {view === 'Calendario' && <ReservationsCalendar dates={calendarDates} reservations={calendarReservations} roomType={roomType} onOpen={setSelectedKey}/>}

    {view === 'Lista' && <section className="panel reservations-table-panel">
      <header><div><span>RESERVAS EN EL PERIODO</span><h2>{filtered.length} resultados</h2></div><span className="simulation-label">{hasReservations ? 'GOOGLE SHEETS' : 'SIN DATOS'}</span></header>
      <div className="table-scroll"><table className="reservations-table">
        <thead><tr><th>Reserva</th><th>Huésped</th><th>Estancia</th><th>Habitación</th><th>Personas</th><th>Estado</th><th>Canal</th><th>Total</th><th>Saldo</th><th>Pago</th><th/></tr></thead>
        <tbody>{filtered.map(reservation => {
          const due = Math.max(0, reservation.total - reservation.paid)
          const paymentLabel = paymentState(reservation)
          return <tr key={reservation.subReservationId} className={!reservation.roomNumber && ACTIVE_STATUSES.includes(reservation.status) ? 'row-attention' : ''} onClick={() => setSelectedKey(reservation.subReservationId)}>
            <td><b>{reservation.id}</b><small>{reservation.subReservationId}</small></td>
            <td><b>{reservation.guestName}</b><small>{reservation.phone}</small></td>
            <td><b>{shortDate(reservation.checkIn)} → {shortDate(reservation.checkOut)}</b><small>{nights(reservation)} noches</small></td>
            <td><b>{reservation.roomNumber ?? 'Sin asignar'}</b><small>{reservation.roomType}</small></td>
            <td>{reservation.adults + reservation.children}<small>{reservation.adults} ad. · {reservation.children} men.</small></td>
            <td><span className={`reservation-status ${reservation.status.toLowerCase().replace(' ', '-')}`}>{reservation.status}</span></td>
            <td>{reservation.channel}</td><td>{money(reservation.total)}</td><td className={due > 0 && reservation.paymentKnown !== false ? 'negative' : ''}>{reservation.paymentKnown === false ? 'Sin registro' : money(due)}</td>
            <td><span className={`payment-status ${paymentLabel.toLowerCase()}`}>{paymentLabel}</span></td><td><button className="row-open" aria-label={`Abrir ${reservation.id}`}><ChevronRight size={16}/></button></td>
          </tr>
        })}</tbody>
      </table>{!filtered.length && <div className="empty-reservations"><Search size={22}/><b>No encontramos reservaciones</b><span>Prueba otro rango o elimina algunos filtros.</span></div>}</div>
    </section>}

    {selected && <ReservationDrawer
      reservation={selected} onClose={() => setSelectedKey(undefined)}
      onUpdate={updateReservation} onRequestCleaning={requestCleaning} onPayment={registerPayment} canRegisterPayment={Boolean(onPayment)} onNotify={onNotify}
    />}
  </div>
}

function ReservationsCalendar({ dates, reservations, roomType, onOpen }: { dates: string[]; reservations: Reservation[]; roomType: 'Todas' | RoomCode; onOpen: (id: string) => void }) {
  const roomGroups = (Object.entries(roomNumbers) as [RoomCode, string[]][]).filter(([code]) => roomType === 'Todas' || roomType === code)
  const unassigned = reservations.filter(reservation => !reservation.roomNumber)
  const columns = `var(--calendar-room-column, 190px) repeat(${dates.length}, minmax(76px, 1fr))`
  const occupancy = (date: string) => new Set(reservations.filter(reservation => reservation.roomNumber && reservation.checkIn <= date && reservation.checkOut > date).map(reservation => reservation.roomNumber)).size

  return <section className="panel reservation-calendar-panel">
    <header><div><span>CALENDARIO DE HABITACIONES</span><h2>Ocupación y asignación</h2></div><div className="calendar-legend"><span><i className="confirmed"/>Confirmada</span><span><i className="in-house"/>Hospedado</span><span><i className="due"/>Saldo pendiente</span></div></header>
    <div className="reservation-calendar-scroll">
      <div className="calendar-date-row" style={{ gridTemplateColumns: columns, minWidth: `calc(var(--calendar-room-column, 190px) + ${dates.length * 76}px)` }}><div className="calendar-corner"><b>17 habitaciones</b><small>Hotel Mis Sueños</small></div>{dates.map(date => { const occupied = occupancy(date); return <div key={date} className={`calendar-date ${date === TODAY ? 'today' : ''}`}><b>{calendarLabel(date)}</b><span>{Math.round(occupied / 17 * 100)}% ocup.</span><small>{reservations.filter(row => row.checkIn === date).length} lleg. · {reservations.filter(row => row.checkOut === date).length} sal.</small></div> })}</div>
      {unassigned.length > 0 && <><div className="calendar-group unassigned-group"><b>Sin habitación asignada</b><span>{unassigned.length} pendientes</span></div><CalendarRoomRow label="Por asignar" dates={dates} reservations={unassigned} columns={columns} onOpen={onOpen}/></>}
      {roomGroups.map(([code, rooms]) => <div key={code} className="calendar-room-group"><div className="calendar-group"><b>{code} · {code === 'NAY' ? 'Suite' : code === 'NA' ? 'Familiar' : code === 'CHA' ? 'King' : code === 'KAA' ? 'Queen económica' : 'Queen balcón'}</b><span>{rooms.length} {rooms.length === 1 ? 'habitación' : 'habitaciones'}</span></div>{rooms.map(room => <CalendarRoomRow key={room} label={room} dates={dates} reservations={reservations.filter(reservation => reservation.roomNumber === room)} columns={columns} onOpen={onOpen}/>)}</div>)}
    </div>
    <footer className="calendar-help">Haz clic en una reservación para abrir su detalle. Las cancelaciones no ocupan espacio en el calendario.</footer>
  </section>
}

function CalendarRoomRow({ label, dates, reservations, columns, onOpen }: { label: string; dates: string[]; reservations: Reservation[]; columns: string; onOpen: (id: string) => void }) {
  const afterLastDay = shiftDate(dates.at(-1)!, 1)
  return <div className="calendar-room-row" style={{ gridTemplateColumns: columns, minWidth: `calc(var(--calendar-room-column, 190px) + ${dates.length * 76}px)` }}>
    <div className="calendar-room-label"><BedDouble size={13}/><b>{label}</b></div>
    {dates.map(date => <div key={date} className={`calendar-day-cell ${date === TODAY ? 'today' : ''}`}/>) }
    {reservations.map(reservation => {
      const visibleStart = reservation.checkIn < dates[0] ? dates[0] : reservation.checkIn
      const visibleEnd = reservation.checkOut > afterLastDay ? afterLastDay : reservation.checkOut
      const startIndex = dates.findIndex(date => date >= visibleStart)
      const endIndex = visibleEnd === afterLastDay ? dates.length : dates.findIndex(date => date >= visibleEnd)
      if (startIndex < 0 || endIndex <= startIndex) return null
      const due = reservation.total > reservation.paid
      return <button key={reservation.subReservationId} className={`calendar-reservation ${reservation.status.toLowerCase().replace(' ', '-')} ${due ? 'has-balance' : ''}`} style={{ gridColumn: `${startIndex + 2} / ${endIndex + 2}` }} onClick={() => onOpen(reservation.subReservationId)} title={`${reservation.guestName} · ${reservation.id}`}><span>{reservation.guestName}</span>{due && <i title="Saldo pendiente"/>}{reservation.cleaningRequested && <Sparkles size={11}/>}</button>
    })}
  </div>
}

function ReservationDrawer({ reservation, onClose, onUpdate, onRequestCleaning, onPayment, canRegisterPayment, onNotify }: {
  reservation: Reservation
  onClose: () => void
  onUpdate: (reservationKey: string, changes: Partial<Reservation>, message: string) => Promise<void>
  onRequestCleaning: (reservation: Reservation) => Promise<void>
  onPayment: (reservationKey: string, amount: number, method: 'Efectivo' | 'Tarjeta' | 'Transferencia', paymentId: string) => Promise<boolean>
  canRegisterPayment: boolean
  onNotify: (message: string) => void
}) {
  const [room, setRoom] = useState(reservation.roomNumber ?? '')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'Efectivo' | 'Tarjeta' | 'Transferencia'>('Efectivo')
  const [savingPayment, setSavingPayment] = useState(false)
  const retryPayment = useRef<{ id: string; amount: number; method: typeof paymentMethod } | null>(null)
  const due = Math.max(0, reservation.total - reservation.paid)
  const requestedPayment = Number(paymentAmount)
  const canPay = canRegisterPayment && !savingPayment && reservation.paymentKnown !== false && requestedPayment > 0 && requestedPayment <= due

  return <div className="drawer-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <aside className="drawer reservation-drawer">
      <header><div><span>RESERVA · {reservation.id}</span><h2>{reservation.guestName}</h2><p>{reservation.channel} · creada {shortDate(reservation.createdAt)}</p></div><button onClick={onClose} aria-label="Cerrar"><X size={18}/></button></header>
      <div className="reservation-alerts">
        {!reservation.roomNumber && <div className="reservation-alert warning"><AlertTriangle size={15}/><span>La llegada todavía no tiene habitación asignada.</span></div>}
        {reservation.paymentKnown === false ? <div className="reservation-alert warning"><CircleDollarSign size={15}/><span>Importe pagado sin registro: debe conciliarse antes de registrar otro pago.</span></div> : due > 0 && <div className="reservation-alert"><CircleDollarSign size={15}/><span>Saldo pendiente de {money(due)}.</span></div>}
        {reservation.cleaningRequested && <div className="reservation-alert cleaning"><Sparkles size={15}/><span>El huésped solicitó limpieza.</span></div>}
      </div>

      <section className="drawer-section"><span className="drawer-label">ESTANCIA</span><div className="reservation-stay"><div><small>Check-in</small><b>{longDate(reservation.checkIn)}</b><em>15:00</em></div><div><small>Check-out</small><b>{longDate(reservation.checkOut)}</b><em>11:00</em></div></div><div className="reservation-facts"><div><small>Noches</small><b>{nights(reservation)}</b></div><div><small>Huéspedes</small><b>{reservation.adults + reservation.children}</b></div><div><small>Tipo</small><b>{reservation.roomType}</b></div><div><small>Canal</small><b>{reservation.channel}</b></div></div></section>

      <section className="drawer-section"><span className="drawer-label">HABITACIÓN</span><div className="room-assignment"><select value={room} onChange={event => setRoom(event.target.value)}><option value="">Sin asignar</option>{(roomNumbers[reservation.roomType] ?? []).map(item => <option key={item}>{item}</option>)}</select><button disabled={reservation.multiRoom === true || room === (reservation.roomNumber ?? '')} onClick={() => void onUpdate(reservation.subReservationId, { roomNumber: room || undefined }, room ? `habitación asignada: ${room}` : 'habitación desasignada')}>Guardar asignación</button></div><small className="field-help">{reservation.multiRoom ? 'Reserva multihabitación: requiere asignación individual y revisión manual.' : 'La asignación se guarda en HMS_IW. La sincronización con Cloudbeds puede actualizarla.'}</small></section>

      <section className="drawer-section"><span className="drawer-label">HUÉSPED</span><div className="guest-contact"><b>{reservation.email}</b><span>{reservation.phone}</span></div>{reservation.notes && <p className="reservation-notes">{reservation.notes}</p>}</section>

      <section className="drawer-section"><span className="drawer-label">PAGO</span><div className="payment-balance"><div><small>Total</small><b>{money(reservation.total)}</b></div><div><small>Pagado</small><b>{reservation.paymentKnown === false ? 'Sin registro' : money(reservation.paid)}</b></div><div><small>Saldo</small><b className={due > 0 && reservation.paymentKnown !== false ? 'negative' : 'positive'}>{reservation.paymentKnown === false ? 'Sin determinar' : money(due)}</b></div></div>{due > 0 && reservation.paymentKnown !== false && <div className="payment-entry"><span>$</span><input type="number" min="1" max={due} value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)} placeholder="Cantidad"/><select aria-label="Método de pago" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as typeof paymentMethod)}><option>Efectivo</option><option>Tarjeta</option><option>Transferencia</option></select><button disabled={!canPay} onClick={() => { setSavingPayment(true); const saved = retryPayment.current; const id = saved && saved.amount === requestedPayment && saved.method === paymentMethod ? saved.id : 'HMS-PAGO-' + crypto.randomUUID(); retryPayment.current = {id,amount:requestedPayment,method:paymentMethod}; void onPayment(reservation.subReservationId, requestedPayment, paymentMethod, id).then(ok => { if (ok) { setPaymentAmount(''); retryPayment.current = null } }).finally(() => setSavingPayment(false)) }}>{savingPayment ? 'Guardando…' : 'Registrar'}</button></div>}</section>

      <footer className="reservation-actions"><button disabled={!reservation.roomNumber || reservation.multiRoom === true || reservation.status === 'Cancelada' || reservation.status === 'No show'} onClick={() => void onRequestCleaning(reservation)}><Sparkles size={14}/>Solicitar limpieza</button>{reservation.status === 'Confirmada' && <button className="primary-action" onClick={() => void onUpdate(reservation.subReservationId, { status: 'Hospedado' }, 'check-in confirmado')}><CheckCircle2 size={14}/>Confirmar check-in</button>}{reservation.status === 'Hospedado' && <button className="primary-action" onClick={() => void onUpdate(reservation.subReservationId, { status: 'Salida' }, 'salida confirmada')}><LogOut size={14}/>Confirmar salida</button>}<button onClick={() => onNotify('El enlace directo se activará al conectar la API de Cloudbeds')}>Abrir en Cloudbeds</button></footer>
    </aside>
  </div>
}
