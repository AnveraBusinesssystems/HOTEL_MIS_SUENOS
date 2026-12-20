import test from 'node:test'
import assert from 'node:assert/strict'
import {reservationAction,cashAction,makeCash} from '../server/cash-operations.mjs'
import {HMS_TABLES,HMS_CONFIG_RANGES} from '../server/hms-schema.mjs'
import cashHandler from '../api/cash.js'
import reservationsHandler from '../api/reservations.js'
const now=new Date('2026-12-20T17:00:00Z'),day=(Date.UTC(2026,11,20)-Date.UTC(1899,11,30))/86400000
const principal={id:'USR-OWNER'},mid='HMS-PAGO-00000000-0000-4000-8000-000000000000',cashId=mid.replace('PAGO','CASH')
function fake(){
 const row=Array(35).fill('')
 Object.assign(row,{0:'CB|1',2:'1',4:'Guest',6:day,7:day+2,9:1,16:'confirmed',20:1000,21:200,22:800,26:'Confirmada',29:'NAY',28:'1 × NAY'})
 const data={RESERVAS:[HMS_TABLES.RESERVAS.headers,row],MOVIMIENTOS_CAJA:[HMS_TABLES.MOVIMIENTOS_CAJA.headers],CIERRES_CAJA:[HMS_TABLES.CIERRES_CAJA.headers]}
 const ranges={
 [HMS_CONFIG_RANGES.rooms]:[['Habitación'],['NAY-17','NAY','','','Sí']],
 [HMS_CONFIG_RANGES.financialCategories]:[['ID'],['ING','Alojamiento','Entrada','Recepción y Reservas','','Sí'],['MANT','Mantenimiento y reparaciones','Salida','Mantenimiento y Alberca','','Sí']],
 [HMS_CONFIG_RANGES.departments]:[['ID'],['REC','Recepción y Reservas','','Sí'],['MAN','Mantenimiento y Alberca','','Sí']],
 [HMS_CONFIG_RANGES.paymentMethods]:[['Método'],['Efectivo','Caja','Sí'],['Tarjeta','Banco','Sí']]
 }
 const commits=[]
 return {data,row,commits,async readTable(t){return data[t]},async readRanges(r){return r.map(k=>ranges[k])},async commit(patches){commits.push(patches);for(const p of patches){const i=p.row-HMS_TABLES[p.table].headerRow;const r=data[p.table][i]??=[];for(const [k,v] of Object.entries(p.values))r[k.charCodeAt(0)-65]=v===null?'':v}}}
}
const payment={action:'reservations.payment',reservationKey:'CB|1',amount:300,method:'Efectivo',paymentId:mid}
const move={action:'cash.movement.create',movementId:cashId,movement:{date:'2026-12-20',amount:100,type:'Salida',paymentMethod:'Efectivo',category:'Mantenimiento',description:'Repair'}}
test('one payment commits both balance and cash, retries never duplicate',async()=>{
 const tx=fake();const result=await reservationAction(tx,payment,principal,now)
 assert.equal(result.paid,500);assert.equal(result.sourceBalance,500);assert.equal(tx.commits[0].length,2)
 assert.equal(tx.data.MOVIMIENTOS_CAJA[1][4],'Alojamiento')
 assert.equal(tx.data.MOVIMIENTOS_CAJA[1][9],'CB|1')
 await reservationAction(tx,payment,principal,now);assert.equal(tx.commits.length,1)
 await assert.rejects(reservationAction(tx,{...payment,amount:1},principal,now),/conciliación/)
})
test('payment rejects unknown, inconsistent, excessive or canceled amounts',async()=>{
 for(const changes of [{21:''},{22:799},{22:''},{16:'cancelled',26:'Cancelada'}]){
  const tx=fake();Object.assign(tx.row,changes);await assert.rejects(reservationAction(tx,payment,principal,now));assert.equal(tx.commits.length,0)
 }
 const tx=fake();await assert.rejects(reservationAction(tx,{...payment,amount:801},principal,now),/supera/)
})
test('assignment validates category, conflict, and suite raw representation',async()=>{
 const tx=fake();const req={action:'reservations.update',reservationKey:'CB|1',changes:{roomNumber:'NAY-17'}}
 const other=tx.row.slice();other[0]='CB|2';other[30]='NAY-17';tx.data.RESERVAS.push(other)
 await assert.rejects(reservationAction(tx,req,principal,now),/ocupada/);tx.data.RESERVAS.pop()
 const saved=await reservationAction(tx,req,principal,now);assert.equal(saved.roomNumber,'NAY-17');assert.equal(tx.row[12],'NAY(1)')
})
test('cash creation, close, and retry are consistent, closed day cannot mutate',async()=>{
 const tx=fake();await cashAction(tx,move,principal,now)
 assert.equal((await cashAction(tx,move,principal,now)).duplicate,true)
 const base={date:'2026-12-20'}
 await cashAction(tx,{action:'cash.day.save',...base,openingCash:500,countedCash:390},principal,now)
 await assert.rejects(cashAction(tx,{action:'cash.day.close',...base},principal,now),/diferencia/)
 const c=await cashAction(tx,{action:'cash.day.close',...base,acceptDifference:true,note:'Faltante'},principal,now)
 assert.equal(c.difference,-10)
 assert.equal(makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashDays[0].closed,true)
 await assert.rejects(cashAction(tx,{...move,movementId:cashId.replace(/0000$/,'0001')},principal,now),/cerrado/)
 await assert.rejects(reservationAction(tx,payment,principal,now),/cerrado/)
 await assert.rejects(cashAction(tx,{action:'cash.movement.annul',movementId:cashId,reason:'Error'},principal,now),/cerrado/)
})
test('annuls independent movement only and keeps audit trail',async()=>{
 const tx=fake();await cashAction(tx,move,principal,now)
 await cashAction(tx,{action:'cash.movement.annul',movementId:cashId,reason:'Error de captura'},principal,now)
 const item=makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[0];assert.equal(item.status,'Anulado')
 await reservationAction(tx,payment,principal,now)
 await assert.rejects(cashAction(tx,{action:'cash.movement.annul',movementId:mid,reason:'Error'},principal,now),/origen/)
})
test('new operational endpoints require session',async()=>{
 for(const handler of [cashHandler,reservationsHandler]){
  const res={setHeader(){},status(n){this.code=n;return this},json(){return this}}
  await handler({method:'POST',headers:{},body:{}},res);assert.equal(res.code,401)
 }
})
