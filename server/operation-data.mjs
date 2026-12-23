import {readSheets} from './google-sheets.mjs'
import {HMS_TABLES,HMS_CONFIG_RANGES,tableRange,validateHeader} from './hms-schema.mjs'
import {makeReservations} from './reservations-data.mjs'
import {randomUUID} from 'node:crypto'

const S='ESTADO_HABITACIONES', L='REGISTRO_LIMPIEZA', R='RESERVAS'
const EPOCH=Date.UTC(1899,11,30), DAY=86400000
const active=v=>/^(sí|si|true|1)$/i.test(String(v))
const fail=message=>{throw Object.assign(Error(message),{domain:true})}
const dateKey=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).format(ms)
const shift=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*DAY).toISOString().slice(0,10)
const stamp=now=>(now.getTime()-5*3600000-EPOCH)/DAY
const instant=v=>typeof v==='number'&&Number.isFinite(v)?new Date(EPOCH+Math.round(v*DAY)+5*3600000).toISOString():String(v||'')
const stateActions={'Marcar sucia':'Sucia','Limpieza solicitada':'Requiere limpieza','Marcar limpia':'Limpia','Terminó limpieza':'Limpia','Habitación aprobada':'Limpia','Inició limpieza':'Requiere limpieza'}
export const issueTypes=['Falta control de TV','Falta control de A/C','Luces no funcionan','A/C no funciona bien','No hay llaves','Falta papel higiénico','Faltan toallas','Otro faltante o falla']
export const operationActions=['Marcar sucia','Limpieza solicitada','Marcar limpia','Incidencia reportada','Incidencia resuelta']
function metadata(row){try{const m=JSON.parse(row[5]);return m&&typeof m==='object'?m:{}}catch{return {note:String(row[5]||'')}}}
function history(log){
 return log.slice(1).map((row,i)=>({row,i,meta:metadata(row)})).filter(({row})=>row[1]&&row[2]).map(({row,i,meta})=>({id:meta.eventId||'legacy-'+i,date:instant(row[0]).slice(0,10),timestamp:instant(row[0]),roomNumber:row[1],action:row[2],worker:String(row[3]||''),work:String(row[4]||''),note:meta.note||'',issueId:meta.issueId,source:meta.source}))
}
function roomRecords(states,config){
 const map=new Map()
 for(const [i,row] of states.entries()){if(i&&row[0]){if(map.has(row[0]))fail('Habitación duplicada en ESTADO_HABITACIONES.');map.set(row[0],{row,index:HMS_TABLES[S].headerRow+i})}}
 const rooms=config.slice(1).filter(r=>active(r[4])&&/^(NAY|NA|CHA|KAA|MUU)-\d+$/.test(String(r[0])))
 if(!rooms.length||new Set(rooms.map(r=>r[0])).size!==rooms.length)fail('No se pudo confirmar el catálogo de habitaciones.')
 return rooms.map(r=>{const found=map.get(r[0]);if(!found)fail('Falta '+r[0]+' en ESTADO_HABITACIONES.');return {...found,roomNumber:r[0],roomType:r[1]}})
}
function roomHistory(record,events){
 const local=events.filter(e=>e.roomNumber===record.roomNumber)
 let cleaning='Requiere limpieza';const issues=new Map()
 // Existing manual incidents are preserved until explicitly resolved.
 if(active(record.row[9])&&!local.some(e=>e.action.startsWith('Incidencia'))){
  const type=issueTypes.includes(record.row[10])?record.row[10]:'Otro faltante o falla'
  issues.set('legacy-'+record.roomNumber,{id:'legacy-'+record.roomNumber,type,status:'Pendiente',reportedAt:instant(record.row[12]),reportedBy:String(record.row[6]||'HMS_IW'),note:String(record.row[10]||'')})
 }
 for(const e of local){
  if(Object.hasOwn(stateActions,e.action))cleaning=stateActions[e.action]
  if(e.action==='Incidencia reportada'){
   const type=issueTypes.includes(e.work)?e.work:'Otro faltante o falla'
   issues.set(e.id,{id:e.id,type,status:'Pendiente',reportedAt:e.timestamp,reportedBy:e.worker,note:e.note})
  }
  if(e.action==='Incidencia resuelta')issues.delete(e.issueId||e.note)
 }
 return {cleaning,issues:[...issues.values()],activityLog:local.slice(-5).reverse().map(e=>({id:e.id,action:e.action,by:e.worker,at:e.timestamp}))}
}
const assigned=(r,room)=>r.assignedRooms.includes(room)
export function operationSnapshot({states,log,config,reservations},now=new Date()){
 const today=dateKey(now),events=history(log),all=makeReservations(reservations,now).reservations
 const roomStates=roomRecords(states,config).map(record=>{
  const current=all.find(r=>r.status==='Hospedado'&&assigned(r,record.roomNumber))
  const next=all.find(r=>r.status==='Confirmada'&&r.checkOut>today&&assigned(r,record.roomNumber))
  const blocked=/bloquead|fuera de servicio/i.test(String(record.row[1]))
  return {roomNumber:record.roomNumber,roomType:record.roomType,occupancy:blocked?'Bloqueada':current?(current.checkOut<=today?'Salida prevista':'Ocupada'):'Libre',currentReservationId:current?.subReservationId,nextReservationId:next?.subReservationId,...roomHistory(record,events)}
 })
 const valid=all.filter(r=>['Confirmada','Hospedado','Salida'].includes(r.status))
 const capacity=roomStates.length
 const dailyOperation=Array.from({length:41},(_,i)=>{
  const date=shift(today,i-10),prior=shift(date,-1),stays=valid.filter(r=>r.checkIn<=date&&r.checkOut>date)
  const rooms=rs=>rs.reduce((n,r)=>n+r.roomCount,0),guests=rs=>rs.reduce((n,r)=>n+r.adults+r.children,0)
  const occupied=rooms(stays),revenue=stays.reduce((n,r)=>n+(r.roomRevenue??0)/((Date.parse(r.checkOut)-Date.parse(r.checkIn))/DAY),0)
  return {date,capacity,occupied,arrivals:rooms(valid.filter(r=>r.checkIn===date)),departures:rooms(valid.filter(r=>r.checkOut===date)),guests:guests(stays),breakfasts:guests(valid.filter(r=>r.checkIn<=prior&&r.checkOut>prior)),revenue,adr:occupied?revenue/occupied:0,revpar:capacity?revenue/capacity:0}
 })
 return {reservations:all,roomStates,operationTasks:[],operationDays:dailyOperation.map(d=>({date:d.date,status:'No iniciado'})),cleaningHistory:events, dailyOperation,generatedAt:now.toISOString()}
}
export async function readOperation(req){
 const [states,log,config,reservations]=await readSheets(req,[tableRange(S),tableRange(L),HMS_CONFIG_RANGES.rooms,tableRange(R)])
 validateHeader(S,states[0]);validateHeader(L,log[0]);validateHeader(R,reservations[0])
 return operationSnapshot({states,log,config,reservations})
}
async function writeContext(tx){
 const states=await tx.readTable(S),log=await tx.readTable(L),[config]=await tx.readRanges([HMS_CONFIG_RANGES.rooms])
 return {rooms:roomRecords(states,config),log,events:history(log)}
}
function nextRow(log){let last=0;for(let i=1;i<log.length;i++)if(log[i].some(v=>v!==''&&v!=null))last=i;return HMS_TABLES[L].headerRow+last+1}
function eventPatches(record,events,row,{actionType,work='',note='',issueId,eventId,source},principal,now){
 const at=stamp(now),worker=principal.name||principal.role
 const values={G:worker,M:at}
 if(actionType==='Marcar limpia')values.I=at
 if(actionType==='Marcar sucia'||actionType==='Limpieza solicitada'){values.H=null;values.I=null}
 if(actionType.startsWith('Incidencia')){
  let issues=roomHistory(record,events).issues
  if(actionType==='Incidencia reportada')issues=[...issues,{id:eventId,type:work,note}]
  else issues=issues.filter(i=>i.id!==issueId)
  values.J=issues.length?'Sí':'No'
  values.K=issues.length?issues.map(i=>i.type+(i.note?' · '+i.note:'')).join('; '):null
  values.L=issues.length?(issues.some(i=>['A/C no funciona bien','Luces no funcionan','Falta control de A/C','Falta control de TV','Otro faltante o falla'].includes(i.type))?'Mantenimiento':issues.some(i=>i.type==='No hay llaves')?'Recepción':'Limpieza'):null
 }
 return [{table:L,row,values:{A:at,B:record.roomNumber,C:actionType,D:worker,E:work,F:JSON.stringify({eventId,note,...(issueId?{issueId}:{}),...(source?{source}:{})})}},{table:S,row:record.index,values}]
}
export async function operationAction(tx,request,principal,now=new Date()){
 const {roomNumber,actionType,eventId,issueId}=request
 if(!operationActions.includes(actionType)||typeof eventId!=='string'||!/^HMS-OP-[0-9a-f-]{36}$/i.test(eventId))fail('Acción de habitación inválida.')
 const note=request.note??'',work=request.work??''
 if(typeof note!=='string'||note.length>500||typeof work!=='string'||work.length>100)fail('Detalle inválido.')
 const ctx=await writeContext(tx),record=ctx.rooms.find(r=>r.roomNumber===roomNumber)
 if(!record)fail('Habitación no activa.')
 const previous=ctx.events.find(e=>e.id===eventId)
 if(previous){if(previous.roomNumber!==roomNumber||previous.action!==actionType||previous.work!==work||previous.note!==note||previous.issueId!==issueId)fail('Identificador de evento ya utilizado.');return {eventId,recorded:true,duplicate:true}}
 const state=roomHistory(record,ctx.events)
 if(actionType==='Incidencia reportada'){
  if(!issueTypes.includes(work))fail('Selecciona un tipo de incidencia.')
  if(state.issues.some(i=>i.type===work&&i.note===note))return {eventId,recorded:true,duplicate:true}
 }else if(actionType==='Incidencia resuelta'){
  if(work!=='')fail('La resolución requiere el identificador de incidencia.')
  if(!['Dueño','Gerencia'].includes(principal.role))fail('Solo Gerencia puede resolver incidencias.')
  if(!state.issues.some(i=>i.id===issueId))fail('La incidencia ya no está pendiente. Actualiza la habitación.')
 }else if(work!=='')fail('El cambio de limpieza no requiere un tipo de trabajo.')
 else if(state.cleaning===stateActions[actionType]&&ctx.events.some(e=>e.roomNumber===roomNumber&&Object.hasOwn(stateActions,e.action)))return {eventId,recorded:true,duplicate:true}
 await tx.commit(eventPatches(record,ctx.events,nextRow(ctx.log),{actionType,work,note,issueId,eventId},principal,now))
 return {eventId,recorded:true,duplicate:false}
}
export async function checkoutCleaningPatches(tx,roomNumbers,principal,now,reservationKey){
 if(!roomNumbers.length)return []
 const ctx=await writeContext(tx),patches=[];let row=nextRow(ctx.log)
 for(const roomNumber of new Set(roomNumbers)){
  const record=ctx.rooms.find(r=>r.roomNumber===roomNumber)
  if(!record)fail('No se encontró '+roomNumber+' en el catálogo activo de habitaciones.')
  patches.push(...eventPatches(record,ctx.events,row++,{actionType:'Marcar sucia',work:'Limpieza de salida',note:'Salida confirmada',eventId:'HMS-OP-'+randomUUID(),source:reservationKey},principal,now))
 }
 return patches
}
