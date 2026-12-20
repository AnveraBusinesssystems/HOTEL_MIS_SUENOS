import {hasSession,sameOriginMutation} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {withHmsWrite} from '../server/hms-data.mjs'
import {HMS_SYNC_TABLE,HMS_SYNC_RANGE,columnName} from '../server/hms-schema.mjs'
import {fetchBookings,fetchDetails} from '../server/cloudbeds.mjs'
import {planSync} from '../server/cloudbeds-sync-plan.mjs'
export const config={maxDuration:300}
const range=HMS_SYNC_RANGE
const validStamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?s:null
const errors={cloudbeds_key_missing:'API_CLOUDBEDS no configurada en Vercel.',sheet_schema:'La estructura de RESERVAS no coincide.',busy:'Ya hay una sincronización en ejecución.',sheet_changed:'RESERVAS cambió durante la consulta. Reintenta.',rooms_missing:'Cloudbeds no devolvió las habitaciones completas.'}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(status,message)=>res.status(status).json({ok:false,error:{message}})
 if(!hasSession(req))return fail(401,'Sesión no válida.')
 if(req.method==='GET'){
  try{const [r]=await readSheets(req,[range]);return res.status(200).json({ok:true,data:{lastSync:validStamp(r[0]?.[0])}})}
  catch{return res.status(200).json({ok:true,data:{lastSync:null}})}
 }
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return fail(405,'Método no permitido.')}
 if(!sameOriginMutation(req))return fail(403,'Origen no permitido.')
 if(!String(req.headers['content-type']??'').startsWith('application/json')||req.body?.action!=='sync')return fail(400,'Solicitud inválida.')
 try{
  const data=await withHmsWrite(req,async tx=>{
   const read=()=>tx.readTable('RESERVAS','Z')
   const rows=await read()
   const bookings=await fetchBookings()
   const details=await fetchDetails(bookings)
   // Preserve existing Cloudbeds reconciliation policy.
   const merged=bookings.map(b=>{const d=details.get(String(b.reservationID));const rooms=Array.isArray(d?.rooms)&&d.rooms.length?d.rooms:b.rooms;return {...b,rooms}})
   const plan=planSync(rows,merged,details)
   if(JSON.stringify(await read())!==JSON.stringify(rows))throw Error('sheet_changed')
   const lastSync=new Date().toISOString()
   const patches=plan.writes.map(w=>{
    const match=w.range.match(/^RESERVAS!A(\d+):Z\1$/)
    if(!match||w.values.length!==1||w.values[0].length!==26)throw Error('sheet_schema')
    return {table:'RESERVAS',row:Number(match[1]),values:Object.fromEntries(w.values[0].map((v,i)=>[columnName(i),v??'']))}
   })
   patches.push({table:HMS_SYNC_TABLE,row:1,values:{A:lastSync,B:JSON.stringify(plan.stats)}})
   await tx.commit(patches)
   return {lastSync,stats:plan.stats}
  },{scope:'sync'})
  return res.status(200).json({ok:true,data})
 }catch(e){
  const code=e instanceof Error?e.message:'unknown'
  return fail(code==='busy'?409:502,errors[code]??'No se pudo completar la sincronización ('+(/^[a-z0-9_]+$/.test(code)?code:'error')+').')
 }
}
