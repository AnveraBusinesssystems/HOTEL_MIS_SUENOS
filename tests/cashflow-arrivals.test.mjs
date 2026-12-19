import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCashflow} from '../server/cashflow-data.mjs'

const epoch=Date.UTC(1899,11,30)
const serial=s=>(Date.parse(s+'T00:00:00Z')-epoch)/86400000
const header=[]
for(const [i,h] of Object.entries({0:'Entrada',1:'Salida',2:'Noches de estancia',9:'Canal',10:'Estado',11:'Ingreso de habitación',12:'Impuestos',13:'Cargos / Extras',14:'Total de reserva',15:'Monto pagado',16:'Saldo',20:'Estado normalizado',21:'Canal normalizado'}))header[i]=h
function booking({arrival='2026-12-20',departure='2026-12-27',base=12000,tax=0,total=base+tax,balance=total,paid=undefined,channel='direct',status='confirmed'}={}){
 const row=[]
 Object.assign(row,{0:serial(arrival),1:serial(departure),2:serial(departure)-serial(arrival),9:channel,10:status,11:base,12:tax,13:0,14:total,15:paid,16:balance,20:status,21:channel})
 return row
}
test('assigns full seven-night reservation once to arrival day, including zero-arrival days',()=>{
 const s=makeCashflow([header,booking()],'2026-12')
 assert.equal(s.dailyArrivals.length,31)
 assert.equal(s.dailyArrivals[19].gross,12000)
 assert.equal(s.dailyArrivals[19].collect,12000)
 assert.equal(s.dailyArrivals[19].pendingBalance,12000)
 assert.equal(s.dailyArrivals[20].gross,0)
 assert.equal(s.arrivalTotals.gross,12000)
})
test('aggregates same-day arrivals and keeps prepaid amounts distinct',()=>{
 const s=makeCashflow([header,booking(),booking({base:3000,balance:0})],'2026-12')
 assert.equal(s.dailyArrivals[19].reservations,2)
 assert.equal(s.dailyArrivals[19].gross,15000)
 assert.equal(s.dailyArrivals[19].pendingBalance,12000)
})
test('cross-month stays belong entirely to the arrival month while old stay totals remain prorated',()=>{
 const rows=[header,booking({arrival:'2026-12-30',departure:'2027-01-06',base:14000})]
 const dec=makeCashflow(rows,'2026-12'),jan=makeCashflow(rows,'2027-01')
 assert.equal(dec.dailyArrivals[29].gross,14000)
 assert.equal(jan.arrivalTotals.gross,0)
 assert.equal(dec.totals.gross,4000)
 assert.equal(jan.totals.gross,10000)
})
test('skips cancellations and no-shows and flags unknown balance and unmodeled OTA amounts',()=>{
 const s=makeCashflow([header,booking({status:'cancelled'}),booking({status:'no_show'}),booking({channel:'agoda',base:2000,tax:0,balance:''})],'2026-12')
 assert.equal(s.arrivalTotals.reservations,1)
 assert.equal(s.arrivalTotals.gross,2000)
 assert.equal(s.arrivalTotals.unmodeledGross,2000)
 assert.equal(s.arrivalTotals.balanceUnknown,1)
 assert.equal(s.arrivalTotals.collect,0)
})
test('reuses Expedia model at full stay value and handles leap-year calendar',()=>{
 const s=makeCashflow([header,booking({arrival:'2028-02-29',departure:'2028-03-02',channel:'expedia',base:10000,tax:2100})],'2028-02')
 assert.equal(s.dailyArrivals.length,29)
 assert.equal(s.dailyArrivals[28].gross,12100)
 assert.equal(s.arrivalTotals.collect,10250)
 assert.equal(s.arrivalTotals.available,7314)
 assert.equal(s.totals.available,3657)
})

test('estimates pending modeled collections separately from gross balance and excludes unmodeled bookings',()=>{
 const rows=[header,booking({base:12000,balance:0,paid:12000}),booking({channel:'expedia',base:10000,tax:2100}),booking({channel:'agoda',base:2000,tax:0}),booking({base:5000,balance:'',paid:2000}),booking({base:6000,balance:'',paid:''})]
 const s=makeCashflow(rows,'2026-12')
 assert.equal(s.arrivalTotals.collect,33250)
 assert.equal(s.arrivalTotals.pendingCollect,13250)
 assert.equal(s.arrivalTotals.pendingCollectUnknown,1)
 assert.equal(s.dailyArrivals[19].pendingCollect,13250)
 assert.equal(s.arrivalTotals.unmodeledGross,2000)
})
test('uses gross unpaid fraction on partial OTA payments and caps out-of-range balances',()=>{
 const s=makeCashflow([header,booking({channel:'expedia',base:10000,tax:2100,balance:6050,paid:6050}),booking({base:4000,balance:9000}),booking({base:3000,balance:-100})],'2026-12')
 assert.equal(s.arrivalTotals.pendingCollect,9125)
 assert.equal(s.arrivalTotals.pendingCollectUnknown,0)
})
