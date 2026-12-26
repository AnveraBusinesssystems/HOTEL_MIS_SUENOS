import test from 'node:test'
import assert from 'node:assert/strict'
import {reservationAction,cashAction,makeCash,cashForPrincipal} from '../server/cash-operations.mjs'
import {HMS_TABLES,HMS_CONFIG_RANGES} from '../server/hms-schema.mjs'
import cashHandler from '../api/cash.js'
import {sessionCookie,principalForPassword} from '../server/site-auth.mjs'
import reservationsHandler from '../api/reservations.js'
const now=new Date('2026-12-20T17:00:00Z'),day=(Date.UTC(2026,11,20)-Date.UTC(1899,11,30))/86400000
const principal={id:'USR-OWNER'},mid='HMS-PAGO-00000000-0000-4000-8000-000000000000',cashId=mid.replace('PAGO','CASH')
function fake(){
 const row=Array(35).fill('')
 Object.assign(row,{0:'CB|1',2:'1',4:'Guest',6:day,7:day+2,9:1,16:'confirmed',20:1000,21:200,22:800,26:'Confirmada',29:'NAY',28:'1 × NAY'})
 const data={RESERVAS:[HMS_TABLES.RESERVAS.headers,row],MOVIMIENTOS_CAJA:[HMS_TABLES.MOVIMIENTOS_CAJA.headers],CIERRES_CAJA:[HMS_TABLES.CIERRES_CAJA.headers]}
 const ranges={
 [HMS_CONFIG_RANGES.rooms]:[['Habitación'],['NAY-17','NAY','','','Sí']],
 [HMS_CONFIG_RANGES.financialCategories]:[['ID'],['ING','Alojamiento','Entrada','Recepción y Reservas','','Sí'],['MANT','Mantenimiento y reparaciones','Salida','Mantenimiento y Alberca','','Sí'],['ADM','Reembolsos','Ambos','Administración y Finanzas','','Sí'],['S','Nómina y honorarios','Salida','Administración y Finanzas','','Sí'],['AG','Agua','Salida','Administración y Finanzas','','Sí'],['LU','Luz','Salida','Administración y Finanzas','','Sí'],['CO','Comisiones','Salida','Administración y Finanzas','','Sí'],['GX','Gasto externo','Salida','Administración y Finanzas','','Sí'],['CK','Cocina','Salida','Alimentos y Bebidas / Cocina','','Sí'],['LAV','Lavandería','Salida','Lavandería','','Sí'],['SER','Servicios públicos','Salida','Administración y Finanzas','','Sí'],['OT','Otros gastos','Salida','Operación General','','Sí']],
 [HMS_CONFIG_RANGES.departments]:[['ID'],['REC','Recepción y Reservas','','Sí'],['MAN','Mantenimiento y Alberca','','Sí'],['ADM','Administración y Finanzas','','Sí'],['CO','Alimentos y Bebidas / Cocina','','Sí'],['LAV','Lavandería','','Sí'],['GEN','Operación General','','Sí']],
 [HMS_CONFIG_RANGES.paymentMethods]:[['Método'],['Efectivo','Caja','Sí'],['Tarjeta','Banco','Sí'],['Transferencia','Banco','Sí']]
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
test('annuls independent movement and latest linked payment atomically, preserving audit trail',async()=>{
 const tx=fake();await cashAction(tx,move,principal,now)
 await cashAction(tx,{action:'cash.movement.annul',movementId:cashId,reason:'Error de captura'},principal,now)
 const item=makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[0];assert.equal(item.status,'Anulado')
 await reservationAction(tx,payment,principal,now)
 const result=await cashAction(tx,{action:'cash.movement.annul',movementId:mid,reason:'Error'},principal,now)
 assert.equal(result.reservation.paid,200);assert.equal(result.reservation.sourceBalance,800)
 assert.equal(tx.row[21],200);assert.equal(tx.row[22],800)
 assert.equal(tx.commits.at(-1).length,2)
 assert.equal(makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[1].status,'Anulado')
 const length=tx.commits.length
 assert.equal((await cashAction(tx,{action:'cash.movement.annul',movementId:mid,reason:'Error'},principal,now)).duplicate,true)
 assert.equal(tx.commits.length,length)
})
test('linked payment annulment rejects stale balances, later records and closed days',async()=>{
 const annul={action:'cash.movement.annul',movementId:mid,reason:'Error'}
 const stale=fake();await reservationAction(stale,payment,principal,now)
 stale.row[21]=510;stale.row[22]=490
 await assert.rejects(cashAction(stale,annul,principal,now),/saldo cambió/)
 const later=fake();await reservationAction(later,payment,principal,now)
 await reservationAction(later,{...payment,paymentId:cashId,amount:10},principal,new Date(now.getTime()+10000))
 await assert.rejects(cashAction(later,annul,principal,now),/saldo cambió|movimientos posteriores/)
 const closed=fake();await reservationAction(closed,payment,principal,now)
 await cashAction(closed,{action:'cash.day.save',date:'2026-12-20',openingCash:0,countedCash:300},principal,now)
 await cashAction(closed,{action:'cash.day.close',date:'2026-12-20'},principal,now)
 await assert.rejects(cashAction(closed,annul,principal,now),/cerrado/)
})
test('new operational endpoints require session',async()=>{
 for(const handler of [cashHandler,reservationsHandler]){
  const res={setHeader(){},status(n){this.code=n;return this},json(){return this}}
  await handler({method:'POST',headers:{},body:{}},res);assert.equal(res.code,401)
 }
})

const refund={action:'reservations.refund',reservationKey:'CB|1',amount:150,method:'Tarjeta',refundId:cashId,reason:'Devolución parcial confirmada',date:'2026-12-20',confirmed:true}
test('refund reduces paid and increases the balance, commits the linked expense once',async()=>{
 const tx=fake();const result=await reservationAction(tx,refund,principal,now)
 assert.equal(result.paid,50);assert.equal(result.sourceBalance,950)
 assert.equal(tx.commits.length,1);assert.equal(tx.commits[0].length,2)
 const movement=makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[0]
 assert.equal(movement.category,'Reembolso');assert.equal(movement.type,'Salida');assert.equal(movement.reservationId,'CB|1');assert.equal(movement.amount,150)
 await reservationAction(tx,refund,principal,now);assert.equal(tx.commits.length,1)
 await assert.rejects(reservationAction(tx,{...refund,amount:100},principal,now),/conciliación/)
 await assert.rejects(cashAction(tx,{action:'cash.movement.annul',movementId:cashId,reason:'Error'},principal,now),/origen/)
})
test('refund may reimburse canceled guests but rejects excess, unknown balance, closed day or missing confirmation',async()=>{
 const canceled=fake();Object.assign(canceled.row,{16:'cancelled',26:'Cancelada'})
 assert.equal((await reservationAction(canceled,refund,principal,now)).paid,50)
 for(const request of [{...refund,amount:201},{...refund,confirmed:false},{...refund,date:'2026-12-19'}]){
  const tx=fake();await assert.rejects(reservationAction(tx,request,principal,now));assert.equal(tx.commits.length,0)
 }
 const unknown=fake();unknown.row[21]='';await assert.rejects(reservationAction(unknown,refund,principal,now),/conciliar/)
 const closed=fake();await cashAction(closed,{action:'cash.day.save',date:'2026-12-20',openingCash:0,countedCash:0},principal,now);await cashAction(closed,{action:'cash.day.close',date:'2026-12-20'},principal,now)
 await assert.rejects(reservationAction(closed,refund,principal,now),/cerrado/)
})
test('a payment retry after a later refund never duplicates or falsely compares balance monotonically',async()=>{
 const tx=fake();await reservationAction(tx,payment,principal,now)
 await reservationAction(tx,{...refund,amount:400},principal,now)
 const result=await reservationAction(tx,payment,principal,now);assert.equal(result.paid,100);assert.equal(tx.commits.length,2)
})
test('each independent category stores and returns its intended label',async()=>{
 const categories=['Agua','Cocina','Comisiones','Gasto externo','Lavandería','Luz','Mantenimiento','Otro gasto','Salarios','Servicios']
 for(const category of categories){const tx=fake();await cashAction(tx,{...move,movement:{...move.movement,category}},principal,now);const item=makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[0];assert.equal(item.category,category);assert.equal(item.type,'Salida')}
 const tx=fake();await assert.rejects(cashAction(tx,{...move,movement:{...move.movement,category:'Reembolso'}},principal,now),/origen/)
})

test('manager records and reviews all methods today but cannot add, annul or close a prior day',async()=>{
 const tx=fake(),manager={id:'USR-MANAGER',role:'Gerencia'},owner={...principal,role:'Dueño'}
 const cardId=cashId.replace(/0000$/,'0001'),transferId=cashId.replace(/0000$/,'0002'),oldId=cashId.replace(/0000$/,'0003')
 await cashAction(tx,move,manager,now)
 await cashAction(tx,{...move,movementId:cardId,movement:{...move.movement,paymentMethod:'Tarjeta'}},manager,now)
 await cashAction(tx,{...move,movementId:transferId,movement:{...move.movement,paymentMethod:'Transferencia'}},manager,now)
 const prior={...move,movementId:oldId,movement:{...move.movement,date:'2026-12-19',paymentMethod:'Tarjeta'}}
 await assert.rejects(cashAction(tx,prior,manager,now),/solo puede registrar movimientos de hoy/)
 await cashAction(tx,prior,owner,now)
 await assert.rejects(cashAction(tx,{action:'cash.day.save',date:'2026-12-19',openingCash:100},manager,now),/Caja de hoy/)
 await cashAction(tx,{action:'cash.day.save',date:'2026-12-19',openingCash:100},owner,now)
 await cashAction(tx,{action:'cash.day.save',date:'2026-12-20',openingCash:500,countedCash:400},manager,now)
 const full=makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now)
 assert.deepEqual(cashForPrincipal(full,manager).cashMovements.map(x=>x.paymentMethod),['Efectivo','Tarjeta','Transferencia'])
 assert.deepEqual(cashForPrincipal(full,manager).cashDays.map(x=>x.date),['2026-12-20'])
 assert.equal(cashForPrincipal(full,owner).cashMovements.length,4)
 await assert.rejects(cashAction(tx,{action:'cash.movement.annul',movementId:oldId,reason:'Error'},manager,now),/fecha operativa/)
 await cashAction(tx,{action:'cash.movement.annul',movementId:cardId,reason:'Error'},manager,now)
 assert.equal(makeCash(tx.data.MOVIMIENTOS_CAJA,tx.data.CIERRES_CAJA,now).cashMovements[1].status,'Anulado')
 const close=await cashAction(tx,{action:'cash.day.close',date:'2026-12-20'},manager,now)
 assert.equal(close.difference,0) // Transfer expense does not affect cash in the drawer.
})
test('GET Caja scopes actual response by signed identity, not query parameters',async()=>{
 const tx=fake(),realNow=new Date()
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).format(realNow)
 const yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10)
 await cashAction(tx,{...move,movement:{...move.movement,date:today}},principal,realNow)
 await cashAction(tx,{...move,movementId:cashId.replace(/0000$/,'0001'),movement:{...move.movement,date:today,paymentMethod:'Tarjeta'}},principal,realNow)
 await cashAction(tx,{...move,movementId:cashId.replace(/0000$/,'0002'),movement:{...move.movement,date:yesterday,paymentMethod:'Tarjeta'}},principal,realNow)
 const keys=['GCP_PROJECT_NUMBER','GCP_WORKLOAD_IDENTITY_POOL_ID','GCP_WORKLOAD_IDENTITY_PROVIDER_ID','GCP_SERVICE_ACCOUNT_EMAIL','GOOGLE_SPREADSHEET_ID','HMS_SITE_PASSWORD','HMS_MANAGER_PASSWORD','HMS_SESSION_SECRET']
 const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]])),originalFetch=globalThis.fetch
 try{
  keys.forEach(k=>process.env[k]='test-value')
  Object.assign(process.env,{HMS_SITE_PASSWORD:'0123',HMS_MANAGER_PASSWORD:'4567',HMS_SESSION_SECRET:'test-session-secret-not-for-production'})
  globalThis.fetch=async(url)=>{
   const u=new URL(url)
   const data=u.hostname==='sts.googleapis.com'?{access_token:'stub-sts'}:u.hostname==='iamcredentials.googleapis.com'?{accessToken:'stub-access'}:{valueRanges:[{values:tx.data.MOVIMIENTOS_CAJA},{values:tx.data.CIERRES_CAJA}]}
   return {ok:true,json:async()=>data}
  }
  for(const [pin,count] of [['0123',3],['4567',2]]){
   const cookie=sessionCookie(Date.now(),principalForPassword(pin)).split(';')[0]
   const res={setHeader(){},status(n){this.code=n;return this},json(v){this.payload=v;return this}}
   await cashHandler({method:'GET',headers:{cookie,'x-vercel-oidc-token':'stub'},query:{role:'Dueño'}},res)
   assert.equal(res.code,200)
   assert.equal(res.payload.data.cashMovements.length,count)
   if(count===2){assert.deepEqual(res.payload.data.cashMovements.map(x=>x.paymentMethod),['Efectivo','Tarjeta']);assert.ok(res.payload.data.cashMovements.every(x=>x.date===today))}
  }
 }finally{globalThis.fetch=originalFetch;for(const k of keys){if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k]}}
})
