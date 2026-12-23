import test from 'node:test'
import assert from 'node:assert/strict'
import {operationAction,operationSnapshot} from '../server/operation-data.mjs'
import {reservationAction} from '../server/cash-operations.mjs'
import {HMS_TABLES,HMS_CONFIG_RANGES} from '../server/hms-schema.mjs'
import operationHandler from '../api/operation.js'
import {randomUUID} from 'node:crypto'
const now=new Date('2026-12-22T16:00:00Z'),day=(Date.UTC(2026,11,22)-Date.UTC(1899,11,30))/86400000
const owner={id:'USR-OWNER',name:'Cuenta principal',role:'Dueño'},manager={id:'USR-MANAGER',name:'Gerencia',role:'Gerencia'}
const request=(roomNumber,actionType,extra={})=>({action:'operation.event',roomNumber,actionType,eventId:'HMS-OP-'+randomUUID(),...extra})
function fixture(){
 const rooms=['NAY-17','CHA-1'],config=[['Habitación'],...rooms.map(r=>[r,r.split('-')[0],'','',true])]
 const states=[HMS_TABLES.ESTADO_HABITACIONES.headers,...rooms.map(r=>[r,'Libre','','','Sin acción','Pendiente','','','','No'])]
 const log=[HMS_TABLES.REGISTRO_LIMPIEZA.headers]
 const booking=Array(35).fill('')
 Object.assign(booking,{0:'CB|1',2:'1',4:'Test guest',6:day-2,7:day,9:2,13:2,16:'in_house',17:4000,26:'Hospedado',29:'NAY|CHA',30:rooms.join('|'),31:rooms[0]})
 const reservations=[HMS_TABLES.RESERVAS.headers,booking]
 const tables={ESTADO_HABITACIONES:states,REGISTRO_LIMPIEZA:log,RESERVAS:reservations}
 const commits=[]
 const tx={async readTable(t){return tables[t]},async readRanges(r){assert.deepEqual(r,[HMS_CONFIG_RANGES.rooms]);return [config]},async commit(patches){commits.push(patches);for(const p of patches){const row=tables[p.table][p.row-HMS_TABLES[p.table].headerRow]??=[];for(const [k,v] of Object.entries(p.values))row[k.charCodeAt(0)-65]=v??'';if(p.table==='RESERVAS'&&p.values.Q==='checked_out')row[26]='Salida'}}}
 return {states,log,config,reservations,commits,tx,snapshot:(time=now)=>operationSnapshot({states,log,config,reservations},time)}
}
test('room-state events persist across midnight; multiple issues remain independent of cleaning',async()=>{
 const f=fixture(),room='CHA-1'
 const get=()=>f.snapshot().roomStates.find(r=>r.roomNumber===room)
 assert.equal(get().cleaning,'Requiere limpieza');assert.equal(get().occupancy,'Salida prevista')
 const clean=request(room,'Marcar limpia');await operationAction(f.tx,clean,owner,now)
 assert.equal(get().cleaning,'Limpia');assert.equal((await operationAction(f.tx,clean,owner,now)).duplicate,true)
 const issue=request(room,'Incidencia reportada',{work:'A/C no funciona bien',note:'Prueba'})
 await operationAction(f.tx,issue,manager,now)
 const tv=request(room,'Incidencia reportada',{work:'Falta control de TV'});await operationAction(f.tx,tv,owner,now)
 assert.equal(get().issues.length,2);assert.equal(get().cleaning,'Limpia')
 await operationAction(f.tx,request(room,'Incidencia resuelta',{issueId:issue.eventId}),manager,now)
 assert.equal(get().issues.length,1);assert.equal(get().issues[0].id,tv.eventId)
 const tomorrow=f.snapshot(new Date('2026-12-23T16:00:00Z')).roomStates.find(r=>r.roomNumber===room)
 assert.equal(tomorrow.cleaning,'Limpia');assert.equal(tomorrow.issues.length,1)
 assert.equal(f.states[2][5],'Pendiente')
 assert.equal(f.states[2][9],'Sí')
})
test('checkout atomically marks every assigned room dirty; retries do not overwrite later cleaning',async()=>{
 const f=fixture()
 const checkout={action:'reservations.update',reservationKey:'CB|1',changes:{status:'Salida'}}
 const saved=await reservationAction(f.tx,checkout,owner,now)
 assert.equal(saved.status,'Salida');assert.equal(f.commits.length,1)
 assert.equal(f.commits[0].length,5)
 assert.ok(f.snapshot().roomStates.every(r=>r.cleaning==='Sucia'&&r.occupancy==='Libre'))
 await operationAction(f.tx,request('CHA-1','Marcar limpia'),manager,now)
 await reservationAction(f.tx,checkout,owner,now)
 assert.equal(f.snapshot().roomStates.find(r=>r.roomNumber==='CHA-1').cleaning,'Limpia')
 assert.equal(f.log.length,4)
})
test('invalid room and issue requests never write; anonymous endpoint is rejected',async()=>{
 const f=fixture()
 await assert.rejects(operationAction(f.tx,request('missing','Marcar limpia'),owner,now),/no activa/)
 await assert.rejects(operationAction(f.tx,request('CHA-1','Incidencia reportada',{work:'invalid'}),owner,now),/tipo de incidencia/)
 await assert.rejects(operationAction(f.tx,request('CHA-1','Incidencia resuelta',{issueId:'unknown'}),owner,now),/pendiente/)
 assert.equal(f.commits.length,0)
 for(const method of ['GET','POST']){
  const res={setHeader(){},status(code){this.code=code;return this},json(){return this}}
  await operationHandler({method,headers:{}},res);assert.equal(res.code,401)
 }
})
