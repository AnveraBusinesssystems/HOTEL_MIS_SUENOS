// Pure reconciliation helpers. Never infer cancellations from missing records.
const epoch=Date.UTC(1899,11,30), day=86400000
const serial=v=>{const s=String(v??'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('invalid_date');const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error('invalid_date');return (n-epoch)/day}
const money=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null
const channel=v=>{const s=String(v??'').toLowerCase().trim();return /expedia/.test(s)?'expedia':/booking[ _-]*engine|motor de reservas|direct/.test(s)?'direct':/walk[ _-]*in|sin reserva previa/.test(s)?'expedia':/booking/.test(s)?'booking':/agoda|priceline/.test(s)?'agoda':/airbnb/.test(s)?'airbnb':s}
// Verified reconciliations, keyed by immutable Cloudbeds IDs.
const channelOverrides=new Map([['62XMDQSXZ3','direct'],['6GRQYM8Z73','direct'],['6XNSNP3UYF','direct']])
const cancelledOverrides=new Set(['6HYZGWCFE3','6HYC9HY95C'])
const status=v=>String(v??'').toLowerCase().replace('cancelled','canceled')
const category=v=>{const s=String(v??'').toUpperCase();return /SUITE|NAY/.test(s)?'Suite':/MUUYAL|BALCON|BALCONY|MUU/.test(s)?'Balcony':/CHAK|KING|CHA/.test(s)?'Chak':/KA.AN|ECONOM|KAA/.test(s)?'Economy':/FAMILY|FAMILIAR|\bNA\b/.test(s)?'Family':null}
export function planSync(rows,bookings,details,now=new Date()){
 const expected={1:'Sistema de origen',2:'ID de reserva',4:'Nombre del huésped',6:'Entrada',7:'Salida',12:'Habitaciones asignadas',16:'Estado',17:'Ingreso de habitación',20:'Total de reserva',21:'Monto pagado',22:'Saldo',25:'Última actualización'}
 for(const [i,h] of Object.entries(expected))if(rows[0]?.[i]!==h)throw Error('sheet_schema')
 const existing=rows.slice(1).map((r,i)=>({r,n:i+2})).filter(x=>x.r[0])
 const writes=[],issues=[],seen=new Set()
 const stats={new:0,modified:0,canceled:0,unchanged:0,conflicts:0}
 let next=Math.max(1,...existing.map(x=>x.n))+1
 const stamp=(now.getTime()-epoch)/day
 for(const b of bookings){
  const id=String(b.reservationID??'');if(!id||seen.has(id))throw Error('duplicate_api_id');seen.add(id)
  let ch=channel(b.sourceName);const ref=String(b.thirdPartyIdentifier??'').trim()
  const exact=existing.filter(x=>String(x.r[2])===id&&String(x.r[1]).toLowerCase()==='cloudbeds')
  // Preserve verified manual Expedia classification when Cloudbeds calls it a Walk-In.
  if(ch==='direct'&&(channel(exact[0]?.r[15])==='expedia'||/^26[12]\d{7}$/.test(ref)))ch='expedia'
  ch=channelOverrides.get(id)??ch
  const aliases=ref?existing.filter(x=>String(x.r[3]??'').trim()===ref&&channel(x.r[15])===ch&&status(x.r[16])!=='canceled'&&!exact.includes(x)):[]
  if(exact.length>1||aliases.length){stats.conflicts++;issues.push({id,reason:'Referencia externa duplicada o ID ambiguo'});continue}
  const old=exact[0];const prev=old?.r??[]
  const a=serial(b.startDate),z=serial(b.endDate);if(z<=a)throw Error('invalid_stay')
  // Internal stop-sold policy: never reactivate Booking arrivals from 2026-12-13 onward.
  const blockedBooking=ch==='booking'&&a>=serial('2026-12-13')
  const canceled=status(b.status)==='canceled'||blockedBooking||cancelledOverrides.has(id)||ref==='2617061890'
  if(!old&&canceled){stats.unchanged++;continue}
  const rooms=Array.isArray(b.rooms)?b.rooms:[]
  const unique=new Map();for(const room of rooms){const k=String(room.reservationRoomID??room.subReservationID??'');if(!k)continue;unique.set(k,room)}
  const rr=[...unique.values()]
  const counts=new Map();let nights=0;const assigned=[]
  for(const room of rr){const c=category(room.roomTypeName);if(!c)continue;counts.set(c,(counts.get(c)??0)+1);nights+=serial(room.endDate??b.endDate)-serial(room.startDate??b.startDate);const name=String(room.roomName??'').trim();if(/^(NAY|NA|CHA|KAA|MUU)-\d+$/.test(name))assigned.push(name)}
  if(!canceled&&(!rr.length||[...counts.values()].reduce((a,b)=>a+b,0)!==rr.length||nights<=0)){stats.conflicts++;issues.push({id,reason:'Habitaciones sin categoría o identificador verificable'});continue}
  const d=details.get(id);if(!d)throw Error('missing_detail')
  const f=d.balanceDetailed??{}
  const total=money(f.grandTotal),paid=money(f.paid),balance=money(d.balance??b.balance),subtotal=money(f.subTotal),tax=money(f.taxesFees),extras=money(f.additionalItems)
  const row=Array.from({length:26},(_,i)=>prev[i]??'')
  const put=(i,v)=>{if(v!==null&&v!==undefined&&v!=='')row[i]=v}
  put(0,'CB|'+id);put(1,'cloudbeds');put(2,id);put(3,ref);put(4,b.guestName);if(!old&&b.dateCreated)put(5,serial(b.dateCreated))
  put(6,a);put(7,z);put(8,z-a);if(rr.length&&counts.size){put(9,rr.length);put(10,nights);put(11,[...counts].map(([c,n])=>n+' × '+c).join(', '))}
  if(!canceled&&rr.length&&assigned.length===rr.length)row[12]=[...new Set(assigned)].map(s=>s==='NAY-17'?'NAY(1)':s.replace('-','')).join(', ')
  put(13,money(b.adults));put(14,money(b.children));put(15,ch);put(16,canceled?'cancelled':status(b.status))
  // Existing financial values may be reconciled independently. Never replace them silently.
  if(!old||(!canceled&&[17,18,19,20,21,22].every(i=>prev[i]===''||prev[i]===undefined))){
   if([subtotal,tax,extras,total,paid,balance].every(v=>v!==null)&&Math.abs(subtotal+tax+extras-total)<0.02&&Math.abs(total-paid-balance)<0.02){for(const [i,v] of [[17,subtotal],[18,tax],[19,extras],[20,total],[21,paid],[22,balance]])put(i,v);if(nights>0)put(23,subtotal/nights)}
   else {stats.conflicts++;issues.push({id,reason:'Desglose financiero incompleto'});continue}
  }else if(!canceled&&[total,paid,balance].some((v,i)=>v!==null&&money(prev[[20,21,22][i]])!==v)){issues.push({id,reason:'Importes existentes requieren conciliación'});stats.conflicts++}
  if(!old&&b.dateCreated)put(24,a-serial(b.dateCreated))
  if(old&&row.slice(0,25).every((v,i)=>String(v)===String(prev[i]??''))){stats.unchanged++;continue}
  row[25]=stamp
  writes.push({range:'RESERVAS!A'+(old?.n??next)+':Z'+(old?.n??next),values:[row]})
  if(!old){stats.new++;next++}else if(canceled&&status(prev[16])!=='canceled')stats.canceled++;else stats.modified++
 }
 return {writes,stats,issues}
}
