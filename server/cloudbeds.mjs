const root='https://api.cloudbeds.com/api/v1.3/'
async function get(endpoint,params){
 const key=process.env.API_CLOUDBEDS
 if(!key)throw Error('cloudbeds_key_missing')
 const url=new URL(endpoint,root)
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v))
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch(url,{headers:{'x-api-key':key,Accept:'application/json'},signal:AbortSignal.timeout(15000)})
  if(r.status===429&&attempt<2){await new Promise(resolve=>setTimeout(resolve,1500*(attempt+1)));continue}
  if(!r.ok)throw Error('cloudbeds_http_'+r.status)
  const body=await r.json()
  if(body.success===false)throw Error('cloudbeds_rejected')
  return body.data??body
 }
 throw Error('cloudbeds_rate_limit')
}
const date=d=>d.toISOString().slice(0,10)
export async function fetchBookings(now=new Date()){
 const today=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)+'T00:00:00Z')
 if(!Number.isFinite(today.getTime()))throw Error('invalid_today')
 const start=new Date(today);start.setUTCDate(start.getUTCDate()-45)
 const end=new Date(today);end.setUTCDate(end.getUTCDate()+180)
 const seen=new Map()
 for(let a=start;a<=end;){
  const b=new Date(a);b.setUTCDate(b.getUTCDate()+89);if(b>end)b.setTime(end.getTime())
  let finished=false
  for(let page=1;page<=100;page++){
   const d=await get('getReservations',{checkInFrom:date(a),checkInTo:date(b),includeAllRooms:true,includeGuestsDetails:false,datesQueryMode:'rooms',pageNumber:page,pageSize:100})
   const rows=Array.isArray(d)?d:d.reservations??d.bookings??d.items
   if(!Array.isArray(rows))throw Error('cloudbeds_schema')
   let added=0
   for(const r of rows){if(!r.reservationID)throw Error('cloudbeds_missing_id');const id=String(r.reservationID);if(!seen.has(id))added++;if(!seen.has(id)||String(r.dateModified??'')>=String(seen.get(id).dateModified??''))seen.set(id,r)}
   if(rows.length<100){finished=true;break}
   if(!added)throw Error('cloudbeds_pagination')
  }
  if(!finished)throw Error('cloudbeds_page_limit')
  a=new Date(b);a.setUTCDate(a.getUTCDate()+1)
 }
 return [...seen.values()]
}
export async function fetchDetails(bookings){
 const results=new Map()
 // Limit concurrency to avoid overloading Cloudbeds.
 for(let i=0;i<bookings.length;i+=3){
  await Promise.all(bookings.slice(i,i+3).map(async b=>{
   const id=String(b.reservationID)
   const d=await get('getReservation',{reservationID:id})
   if(!d||typeof d!=='object'||Array.isArray(d)||!d.balanceDetailed)throw Error('cloudbeds_detail_schema')
   if(d.reservationID&&String(d.reservationID)!==id)throw Error('cloudbeds_detail_id')
   results.set(id,d)
  }))
 }
 return results
}
