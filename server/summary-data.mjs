const dateKey=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('sheet_schema');return new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10)}
const num=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('sheet_schema');return v}
const check=(rows,headers)=>{for(const [i,h] of Object.entries(headers))if(rows[0]?.[i]!==h)throw Error('sheet_schema')}
export function makeSummary(monthRows,dayRows,now=new Date(),reservationRows=[],ledger=null){
  check(monthRows,{0:'Mes',1:'Noches-habitación disponibles',2:'Noches-habitación ocupadas',4:'Ingreso de habitaciones',7:'Reservas activas',8:'Reservas canceladas'})
  check(dayRows,{0:'Fecha',2:'Habitaciones disponibles',3:'Habitaciones ocupadas',4:'Ocupación',13:'Ingreso estimado de habitaciones'})
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]))
  const today=parts.year+'-'+parts.month+'-'+parts.day
  const present=r=>r[0]!==undefined&&r[0]!==''
  const monthly=monthRows.slice(1).filter(present).map(r=>{const date=dateKey(r[0]),key=date.slice(0,7);return {key,year:Number(key.slice(0,4)),month:Number(key.slice(5)),label:new Intl.DateTimeFormat('es-MX',{month:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')),revenue:num(r[4]),soldNights:num(r[2]),availableNights:num(r[1]),bookings:num(r[7]),cancellations:num(r[8]),costs:0,costsAvailable:false,forecastRevenue:0,forecastOccupancy:0}}).sort((a,b)=>a.key.localeCompare(b.key))
  if(ledger){
    const totals=new Map(),seen=new Set()
    for(const r of ledger.slice(1)){
      if(!r[0]||r[13]!=='Activo'||r[3]!=='Salida'||r[4]==='Depósitos y retiros'||r[4]==='Reembolsos')continue
      if(seen.has(r[0]))throw Error('sheet_schema')
      seen.add(r[0])
      const date=dateKey(r[2]),amount=num(r[8])
      if(amount<0)throw Error('sheet_schema')
      if(date>today)continue
      const key=date.slice(0,7)
      totals.set(key,(totals.get(key)??0)+Math.round(amount*100))
    }
    for(const row of monthly){
      row.costs=(totals.get(row.key)??0)/100
      row.costsAvailable=row.key<=today.slice(0,7)&&totals.has(row.key)
    }
  }
  const daily=dayRows.slice(1).filter(present).map(r=>({date:dateKey(r[0]),capacity:num(r[2]),occupied:num(r[3]),occupancy:num(r[4])*100,revenue:num(r[13])})).sort((a,b)=>a.date.localeCompare(b.date))
  const period=today.slice(0,7)
  const month=monthly.find(r=>r.key===period)
  const start=Date.parse(period+'-01T00:00:00Z')
  const end=Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),1)
  const days=(end-start)/86400000
  const capacity=month?month.availableNights/days:0
  const performance=Array.from({length:days},(_,i)=>({date:new Date(start+i*86400000).toISOString().slice(0,10),ingresos:0,ocupacion:0}))
  if(reservationRows.length){
    check(reservationRows,{0:'Entrada',1:'Salida',2:'Noches de estancia',3:'Habitaciones reservadas',11:'Ingreso de habitación',20:'Estado normalizado'})
    for(const r of reservationRows.slice(1)){
      if(!present(r)||/cancel|no[ _-]?show|no se present/i.test(String(r[20]??'')))continue
      if(typeof r[0]!=='number'||typeof r[1]!=='number')continue
      const arrival=dateKey(r[0]),departure=dateKey(r[1]);const rooms=Number(r[3])||0;const nights=Number(r[2])||0;const revenue=Number(r[11])||0
      for(const d of performance)if(d.date>=arrival&&d.date<departure){d.ingresos+=nights>0?revenue/nights:0;d.ocupacion+=capacity>0?rooms/capacity*100:0}
    }
  }
  return {monthly,performance,rateDays:daily.filter(r=>r.date>=today).slice(0,7).map(r=>({date:r.date,occupancy:r.occupancy,occupied:r.occupied,available:Math.max(0,r.capacity-r.occupied)})),generatedAt:now.toISOString()}
}
