const dateKey=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('sheet_schema');return new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10)}
const num=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('sheet_schema');return v}
const check=(rows,headers)=>{for(const [i,h] of Object.entries(headers))if(rows[0]?.[i]!==h)throw Error('sheet_schema')}
export function makeSummary(monthRows,dayRows,now=new Date()){
  check(monthRows,{0:'Mes',1:'Noches-habitación disponibles',2:'Noches-habitación ocupadas',4:'Ingreso de habitaciones',7:'Reservas activas',8:'Reservas canceladas'})
  check(dayRows,{0:'Fecha',2:'Habitaciones disponibles',3:'Habitaciones ocupadas',4:'Ocupación',13:'Ingreso estimado de habitaciones'})
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]))
  const today=parts.year+'-'+parts.month+'-'+parts.day
  const present=r=>r[0]!==undefined&&r[0]!==''
  const monthly=monthRows.slice(1).filter(present).map(r=>{const date=dateKey(r[0]),key=date.slice(0,7);return {key,year:Number(key.slice(0,4)),month:Number(key.slice(5)),label:new Intl.DateTimeFormat('es-MX',{month:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')),revenue:num(r[4]),soldNights:num(r[2]),availableNights:num(r[1]),bookings:num(r[7]),cancellations:num(r[8]),costs:0,costsAvailable:false,forecastRevenue:0,forecastOccupancy:0}}).sort((a,b)=>a.key.localeCompare(b.key))
  const daily=dayRows.slice(1).filter(present).map(r=>({date:dateKey(r[0]),capacity:num(r[2]),occupied:num(r[3]),occupancy:num(r[4])*100,revenue:num(r[13])})).sort((a,b)=>a.date.localeCompare(b.date))
  return {monthly,performance:daily.filter(r=>r.date<=today).slice(-14).map(r=>({date:r.date,ingresos:r.revenue,ocupacion:r.occupancy})),rateDays:daily.filter(r=>r.date>=today).slice(0,7).map(r=>({date:r.date,occupancy:r.occupancy,occupied:r.occupied,available:Math.max(0,r.capacity-r.occupied)})),generatedAt:now.toISOString()}
}
