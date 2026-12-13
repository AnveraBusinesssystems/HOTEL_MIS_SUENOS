// Read the calculated room indicators, not raw guest records.
const roomCodes = new Set(['NAY','NA','CHA','KAA','MUU'])
const number = value => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('sheet_schema')
  return value
}
const dateKey = value => new Date(Date.UTC(1899,11,30) + Math.floor(number(value))*86400000).toISOString().slice(0,10)
const monthKey = (year, month) => year + '-' + String(month).padStart(2,'0')
const ratio = (a,b) => b ? a/b : 0
export function readRoomIndicators(values, now = new Date()) {
  const headers = ['Mes','Año','Número de mes','Código','Tipo','Habitaciones activas','Noches disponibles','Noches vendidas','Ocupación','Ingreso asignado','ADR','RevPAR']
  if (headers.some((header,i) => values[0]?.[i] !== header)) throw new Error('sheet_schema')
  const seen = new Set()
  const rows = values.slice(1).filter(row => row[0] !== undefined && row[0] !== '').map(row => {
    const year = number(row[1]), month = number(row[2]), code = String(row[3]).trim()
    const period = monthKey(year,month), key = period + '-' + code
    if (!roomCodes.has(code) || !Number.isInteger(year) || year < 2020 || !Number.isInteger(month) || month < 1 || month > 12 || dateKey(row[0]).slice(0,7) !== period || seen.has(key)) throw new Error('sheet_schema')
    seen.add(key)
    return {key,year,month,period,code,name:String(row[4] || code),rooms:number(row[5]),availableNights:number(row[6]),soldNights:number(row[7]),revenue:number(row[9])}
  }).sort((a,b) => a.key.localeCompare(b.key))
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]))
  const current = parts.year + '-' + parts.month
  const latest = rows.filter(row => row.period <= current).at(-1)?.period
  return {
    roomMonthly:rows.map(({key,year,month,code,soldNights,availableNights,revenue})=>({key,year,month,code,soldNights,availableNights,revenue})),
    roomPerformance:rows.filter(row=>row.period===latest).map(row=>({code:row.code,name:row.name,rooms:row.rooms,occupancy:ratio(row.soldNights,row.availableNights)*100,adr:ratio(row.revenue,row.soldNights),revpar:ratio(row.revenue,row.availableNights),historicalAdr:ratio(row.revenue,row.soldNights)})),
    generatedAt:now.toISOString()
  }
}
