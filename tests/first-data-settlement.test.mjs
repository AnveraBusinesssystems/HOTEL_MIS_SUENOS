import test from 'node:test'
import assert from 'node:assert/strict'
import {HMS_TABLES} from '../server/hms-schema.mjs'
import {FIRST_DATA_RATE,firstDataNet,makeCashflow,reservationForecastBankCollection,reservationForecastCollection} from '../server/cashflow-data.mjs'
import {makeForecast} from '../server/cashflow-forecast.mjs'

const headers=HMS_TABLES.RESERVAS.headers.slice(0,28),plans=[HMS_TABLES.CASHFLOW_PRONOSTICO.headers],ledger=HMS_TABLES.MOVIMIENTOS_CAJA.headers
const serial=s=>(Date.parse(s+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000
const booking=(id,channel,paid=0)=>{
 const r=[]
 Object.assign(r,{0:id,6:serial('2026-12-21'),7:serial('2026-12-22'),8:1,15:channel,16:'confirmed',17:10000,18:2100,19:0,20:12100,21:paid,22:12100-paid,26:'confirmed',27:channel})
 return r
}
const movement=(id,amount,method,key,date='2026-12-20')=>{
 const r=[]
 Object.assign(r,{0:id,2:serial(date),3:'Entrada',6:'Pago',7:method,8:amount,9:key,13:'Activo'})
 return r
}

test('First Data rate and cent-rounded net are consistent',()=>{
 assert.equal(FIRST_DATA_RATE,0.0377)
 assert.equal(firstDataNet(1960.49),1886.58)
 assert.equal(firstDataNet(6423.66),6181.49)
 assert.equal(firstDataNet(10250),9863.58)
})
test('processor estimate is shown separately and does not alter OTA or reservation gross values',()=>{
 const exp=booking('a','expedia').slice(6,28)
 const direct=booking('b','direct').slice(6,28)
 assert.equal(reservationForecastCollection(exp),10250)
 assert.equal(reservationForecastBankCollection(exp),9863.58)
 assert.equal(reservationForecastBankCollection(direct),12100)
 const r=makeCashflow([headers.slice(6,28),exp,direct],'2026-12')
 const e=r.channels.find(c=>c.name==='Expedia')
 assert.equal(e.collect,10250)
 assert.equal(e.processorFee,386.42)
 assert.equal(e.bankCollect,9863.58)
 assert.equal(r.channels.find(c=>c.name==='Directo').processorFee,0)
 assert.equal(r.arrivalTotals.bankCollect,21963.58)
 assert.equal(r.arrivalTotals.pendingBankCollect,21963.58)
 assert.equal(r.totals.bankCollect,21963.58)
})
test('forecast nets paid card reservations and future eligible OTA payments without deducting from transfers or unrelated deposits',()=>{
 const f=makeForecast([headers,booking('future','expedia'),booking('direct','direct')],
  [ledger,movement('card',1960.49,'Tarjeta','CB|a'),movement('transfer',100,'Transferencia','CB|b'),movement('unrelated',500,'Tarjeta',null),movement('pending',6423.66,'Tarjeta','CB|c','2026-12-21')],plans,new Date('2026-12-21T20:00:00Z'))
 assert.equal(f.actual.at(-1).income,2486.58)
 assert.equal(f.pendingSettlement,6181.49)
 assert.equal(f.future[1].receipts,9863.58+12100+6181.49)
})
