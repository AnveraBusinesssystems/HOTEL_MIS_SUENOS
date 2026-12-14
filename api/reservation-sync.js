import {hasSession} from '../server/site-auth.mjs'
import {readSheets,reservationSheetClient} from '../server/google-sheets.mjs'
import {fetchBookings,fetchDetails} from '../server/cloudbeds.mjs'
import {planSync} from '../server/cloudbeds-sync-plan.mjs'
export const config={maxDuration:300}
const meta='HMS_SYNC_STATE'
const range=meta+'!A1:B1'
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
 if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return fail(403,'Origen no permitido.')
 const origin=req.headers.origin
 if(!origin||new URL(origin).host!==req.headers.host)return fail(403,'Origen no permitido.')
 if(!String(req.headers['content-type']??'').startsWith('application/json')||req.body?.action!=='sync')return fail(400,'Solicitud inválida.')
 // Existing session must have a strong password before enabling financial writes.
 if(!process.env.HMS_SITE_PASSWORD||process.env.HMS_SITE_PASSWORD.length<12)return fail(503,'Configura una contraseña del sitio de al menos 12 caracteres para habilitar escritura.')
 let client,locked=false,lockId
 try{
  client=await reservationSheetClient(req)
  const {call}=client
  const schema=await call('?fields=sheets(properties(sheetId,title,gridProperties(rowCount)),developerMetadata)')
  const sheet=schema.sheets.find(s=>s.properties.title==='RESERVAS')
  if(!sheet)throw Error('sheet_schema')
  // A fixed named range is an atomic Sheets-side mutex across serverless instances.
  // It refers to an unused metadata cell and never changes reservation data.
  let state=schema.sheets.find(s=>s.properties.title===meta)
  if(!state){
   try{await call(':batchUpdate',{requests:[{addSheet:{properties:{title:meta,hidden:true,gridProperties:{rowCount:10,columnCount:2}}}}]})}catch{}
   const fresh=await call('?fields=sheets(properties(sheetId,title,gridProperties(rowCount)))')
   state=fresh.sheets.find(s=>s.properties.title===meta)
   if(!state)throw Error('sheet_schema')
  }
  lockId='hmsReservationSyncMutex'
  try{await call(':batchUpdate',{requests:[{addNamedRange:{namedRange:{namedRangeId:lockId,name:'HMS_RESERVATION_SYNC_MUTEX',range:{sheetId:state.properties.sheetId,startRowIndex:1,endRowIndex:2,startColumnIndex:0,endColumnIndex:1}}}}]});locked=true}
  catch{throw Error('busy')}
  const read=async()=>{const d=await call('/values/'+encodeURIComponent('RESERVAS!A1:Z')+'?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER');return d.values??[]}
  const rows=await read()
  const bookings=await fetchBookings()
  const details=await fetchDetails(bookings)
  // Prefer detailed room lists when available. Do not erase assignments on incomplete payloads.
  const merged=bookings.map(b=>{const d=details.get(String(b.reservationID));const rooms=Array.isArray(d?.rooms)&&d.rooms.length?d.rooms:b.rooms;return {...b,rooms}})
  const plan=planSync(rows,merged,details)
  if(JSON.stringify(await read())!==JSON.stringify(rows))throw Error('sheet_changed')
  const lastSync=new Date().toISOString()
  const requests=[]
  const sid=sheet.properties.sheetId
  for(const w of plan.writes){
   const row=Number(w.range.match(/A(\d+):Z/)[1])-1
   if(row>=sheet.properties.gridProperties.rowCount)throw Error('sheet_capacity')
   const values=w.values[0].map(v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v??'')}}))
   requests.push({updateCells:{start:{sheetId:sid,rowIndex:row,columnIndex:0},rows:[{values}],fields:'userEnteredValue'}})
  }
  // Store timestamp in the same atomic transaction as reservation changes.
  requests.push({updateCells:{start:{sheetId:state.properties.sheetId,rowIndex:0,columnIndex:0},rows:[{values:[{userEnteredValue:{stringValue:lastSync}},{userEnteredValue:{stringValue:JSON.stringify(plan.stats)}}]}],fields:'userEnteredValue'}})
  requests.push({deleteNamedRange:{namedRangeId:lockId}})
  await call(':batchUpdate',{requests})
  locked=false
  return res.status(200).json({ok:true,data:{lastSync,stats:plan.stats}})
 }catch(e){
  const code=e instanceof Error?e.message:'unknown'
  return fail(code==='busy'?409:502,errors[code]??'No se pudo completar la sincronización ('+(/^[a-z0-9_]+$/.test(code)?code:'error')+').')
 }finally{
  if(locked&&client)try{await client.call(':batchUpdate',{requests:[{deleteNamedRange:{namedRangeId:lockId}}]})}catch{}
 }
}
