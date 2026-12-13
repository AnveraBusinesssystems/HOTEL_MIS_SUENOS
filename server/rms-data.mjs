// Operational RMS: booked room nights, not a price or demand forecast.
const codes=['NAY','NA','CHA','KAA','MUU']
const DAY=86400000
const serialEpoch=Date.UTC(1899,11,30)
const serialDate=n=>typeof n==='number'&&Number.isFinite(n)?Math.floor(n):null
const key=n=>new Date(serialEpoch+n*DAY).toISOString().slice(0,10)
function todaySerial(now){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]))
 return Math.round((Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day))-serialEpoch)/DAY)
}
function check(rows,headers){for(const [i,h] of Object.entries(headers))if(rows[0]?.[i]!==h)throw Error('sheet_schema')}
function categories(types,code,total,catalog){
 const found=new Map()
 for(const piece of String(types??'').split(/[|;,]/).map(x=>x.trim()).filter(Boolean)){
  const m=piece.match(/^(\d+)\s*[×xX]\s*(NAY|NA|CHA|KAA|MUU)$/i)
  if(!m||!catalog.has(m[2].toUpperCase())||Number(m[1])<=0){found.clear();break}
  const c=m[2].toUpperCase();found.set(c,(found.get(c)??0)+Number(m[1]))
 }
 if(found.size&&[...found.values()].reduce((a,b)=>a+b,0)===total)return found
 const single=String(code??'').trim()
 return total===1&&catalog.has(single)?new Map([[single,1]]):null
}
export function makeRms(catalogRows,stayRows,stateRows,typeRows,now=new Date()){
 check(catalogRows,{0:'Habitación',1:'Código de categoría',2:'Tipo de habitación',4:'Activa'})
 check(stayRows,{0:'Entrada',1:'Salida',3:'Habitaciones reservadas'})
 check(stateRows,{0:'Estado'})
 check(typeRows,{0:'Tipos normalizados',1:'Códigos de categoría'})
 const catalog=new Map(),seen=new Set()
 for(const row of catalogRows.slice(1)){
  const code=String(row[1]??'').trim(),room=String(row[0]??'').trim()
  if(!codes.includes(code)||!room.startsWith(code+'-')||!/^(sí|si|true|1)$/i.test(String(row[4]??'').trim()))continue
  if(seen.has(room))throw Error('sheet_schema')
  seen.add(room)
  const c=catalog.get(code)??{code,name:String(row[2]||code),capacity:0};c.capacity++;catalog.set(code,c)
 }
 if(!catalog.size)throw Error('sheet_schema')
 const today=todaySerial(now),days=180,end=today+days,occupancy=new Map()
 let unresolved=0
 for(let i=1;i<stayRows.length;i++){
  const row=stayRows[i],arrival=serialDate(row[0]),departure=serialDate(row[1])
  if(arrival===null||departure===null||departure<=arrival||departure<=today||arrival>=end)continue
  const status=String(stateRows[i]?.[0]??'').trim().toLowerCase()
  if(/cancel|no[ _-]?show/.test(status))continue
  const total=row[3]
  if(!Number.isInteger(total)||total<=0||!status){unresolved++;continue}
  const parsed=categories(typeRows[i]?.[0],typeRows[i]?.[1],total,catalog)
  if(!parsed){unresolved++;continue}
  for(let day=Math.max(today,arrival);day<Math.min(end,departure);day++){
   for(const [code,count] of parsed){const k=day+'-'+code;occupancy.set(k,(occupancy.get(k)??0)+count)}
  }
 }
 const calendar=[]
 for(let day=today;day<end;day++)for(const code of codes){
  const room=catalog.get(code);if(!room)continue
  const date=key(day),occupied=occupancy.get(day+'-'+code)??0
  calendar.push({id:date+'-'+code,date,roomCode:code,roomName:room.name,capacity:room.capacity,occupied,available:Math.max(0,room.capacity-occupied),occupancy:occupied/room.capacity*100,currentRate:null,recommendedRate:null,pickup7:null,demand:null,reason:null,overbooked:occupied>room.capacity})
 }
 return {calendar,reservationsWithoutCategory:unresolved,generatedAt:now.toISOString()}
}
