// Read-only reservation adapter. Keep a single record per source key.
const DAY=86400000, EPOCH=Date.UTC(1899,11,30)
const date=n=>typeof n==='number'&&Number.isFinite(n)?new Date(EPOCH+Math.floor(n)*DAY).toISOString().slice(0,10):''
const num=n=>typeof n==='number'&&Number.isFinite(n)?n:null
const codes=['NAY','NA','CHA','KAA','MUU']
const status=(normalized,raw)=>{
 const s=String(normalized||raw||'').toLowerCase()
 if(/cancel/.test(s))return 'Cancelada'
 if(/no[ _-]?show/.test(s))return 'No show'
 if(/hosped|in_house|checked_in/.test(s))return 'Hospedado'
 if(/salida|checked_out/.test(s))return 'Salida'
 if(/confirm/.test(s))return 'Confirmada'
 return 'Desconocido'
}
const channel=(normalized,raw)=>{
 const s=String(normalized||raw||'').toLowerCase()
 if(/booking/.test(s))return 'Booking.com'
 if(/expedia/.test(s))return 'Expedia'
 if(/airbnb/.test(s))return 'Airbnb'
 if(/agoda/.test(s))return 'Agoda'
 if(/cloudbeds/.test(s))return 'Cloudbeds'
 if(/direct/.test(s))return 'Directa'
 if(/walk.in/.test(s))return 'Walk-in'
 return String(normalized||raw||'Desconocido')
}
export function makeReservations(rows,now=new Date()){
 const headers={1:'Sistema de origen',2:'ID de reserva',4:'Nombre del huésped',5:'Fecha de reserva',6:'Entrada',7:'Salida',9:'Habitaciones reservadas',16:'Estado',17:'Ingreso de habitación',18:'Impuestos',19:'Cargos / Extras',20:'Total de reserva',21:'Monto pagado',22:'Saldo',26:'Estado normalizado',27:'Canal normalizado',28:'Tipos normalizados',29:'Códigos de categoría',30:'Habitaciones normalizadas',31:'Habitación principal'}
 for(const [i,h] of Object.entries(headers))if(rows[0]?.[i]!==h)throw Error('sheet_schema')
 const reservations=[],seen=new Set()
 let skipped=0
 for(const r of rows.slice(1)){
  if(!r[0])continue
  const checkIn=date(r[6]),checkOut=date(r[7]),key=String(r[0])
  if(!checkIn||!checkOut||checkOut<=checkIn||seen.has(key)){skipped++;continue}
  seen.add(key)
  const roomTypes=String(r[29]||'').split('|').map(s=>s.trim()).filter(c=>codes.includes(c))
  const roomBreakdown=String(r[28]||'').split(/[|;,]/).map(s=>s.trim().match(/^(\d+)\s*[×xX]\s*(NAY|NA|CHA|KAA|MUU)$/i)).filter(Boolean).map(m=>({code:m[2].toUpperCase(),count:Number(m[1])}))
  const assignedRooms=[...new Set(String(r[30]||r[31]||'').split(/[,|;]/).map(s=>s.trim()).filter(s=>/^(NAY|NA|CHA|KAA|MUU)-\d+$/.test(s)))]
  const roomCount=num(r[9])??0
  const total=num(r[20]),paid=num(r[21])
  reservations.push({id:String(r[2]||key),subReservationId:key,guestName:String(r[4]||'Huésped sin nombre'),email:'',phone:'',checkIn,checkOut,adults:num(r[13])??0,children:num(r[14])??0,roomType:roomTypes[0]||roomBreakdown[0]?.code||'SIN_CATEGORIA',roomTypes,roomBreakdown,roomCount,assignedRooms,roomNumber:assignedRooms[0],status:status(r[26],r[16]),channel:channel(r[27],r[15]),total:total??0,totalKnown:total!==null,paid:paid??0,paymentKnown:paid!==null&&total!==null,roomRevenue:num(r[17]),taxes:num(r[18]),extras:num(r[19]),sourceBalance:num(r[22]),multiRoom:roomCount>1,createdAt:date(r[5]),notes:String(r[34]==='OK'?'':r[34]||''),cleaningRequested:false,nights:[]})
 }
 return {reservations:reservations.sort((a,b)=>a.checkIn.localeCompare(b.checkIn)||a.subReservationId.localeCompare(b.subReservationId)),skipped,generatedAt:now.toISOString()}
}
