import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {HMS_TABLES,buildHmsUpdates} from '../server/hms-schema.mjs'
import {makeForecast,forecastAction,operationalToday,readPlans} from '../server/cashflow-forecast.mjs'
import {reservationForecastCollection} from '../server/cashflow-data.mjs'
import handler from '../api/cashflow-forecast.js'
import {sessionCookie} from '../server/site-auth.mjs'

const headers=HMS_TABLES.RESERVAS.headers.slice(0,28),planHeader=HMS_TABLES.CASHFLOW_PRONOSTICO.headers,ledgerHeader=HMS_TABLES.MOVIMIENTOS_CAJA.headers
const now=new Date('2026-12-21T20:00:00Z')
const serial=s=>(Date.parse(s+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000
const booking=({id='one',arrival='2026-12-21',departure='2026-12-28',base=12000,tax=0,total=base+tax,balance=total,paid=0,channel='direct',status='confirmed'}={})=>{
 const row=[]
 Object.assign(row,{0:id,6:serial(arrival),7:serial(departure),8:serial(departure)-serial(arrival),15:channel,16:status,17:base,18:tax,19:0,20:total,21:paid,22:balance,26:status,27:channel})
 return row
}
const movement=(id,date,type,amount,status='Activo')=>{const r=[];Object.assign(r,{0:id,2:serial(date),3:type,6:'Concept',7:'Efectivo',8:amount,13:status});return r}
const plan=(date,amount,concept)=>[serial(date),amount,concept]

test('remaining collections use modeled payout less actual payments, not gross balance fraction',()=>{
 const exp=options=>reservationForecastCollection(booking({channel:'expedia',base:10000,tax:2100,...options}).slice(6,28))
 assert.equal(exp({}),10250)
 assert.equal(exp({paid:6000,balance:6100}),4250)
 assert.equal(exp({paid:10250,balance:1850}),0)
 assert.equal(exp({paid:12100,balance:0}),0)
 assert.equal(exp({paid:'',balance:1850}),0)
 assert.equal(exp({paid:6000,balance:100}),null)
 assert.equal(exp({paid:'',balance:''}),null)
 assert.equal(reservationForecastCollection(booking({channel:'agoda'}).slice(6,28)),null)
 assert.equal(reservationForecastCollection(booking({paid:2000,balance:10000}).slice(6,28)),10000)
})
test('forecasts only future arrivals, includes full stay on arrival, spans year, excludes duplicates and uncertain bookings',()=>{
 const rows=[headers,booking(),booking({id:'x',arrival:'2027-01-02',departure:'2027-01-09',base:8000}),
 booking({id:'c',status:'cancelled'}),booking({id:'n',status:'no_show'}),booking({id:'old',arrival:'2026-12-20'}),booking({id:'unknown',paid:'',balance:''}),booking({id:'dup'}),booking({id:'dup'}),booking({id:'last',arrival:'2027-02-18',departure:'2027-02-19',base:1000}),booking({id:'outside',arrival:'2027-02-19',departure:'2027-02-20'})]
 const f=makeForecast(rows,[ledgerHeader],[planHeader],now)
 assert.equal(f.future.length,60);assert.equal(f.future[0].date,'2026-12-21');assert.equal(f.future.at(-1).date,'2027-02-18')
 assert.equal(f.future[1].receipts,12000);assert.equal(f.future[0].excluded,3);assert.equal(f.future.find(d=>d.date==='2027-01-04').receipts,8000)
 assert.equal(f.future.at(-1).receipts,0)
 assert.equal(f.future.reduce((n,d)=>n+d.receipts,0),20000)
 assert.equal(f.overdueReceivables,1)
})
test('Caja includes active historical cash only; no opening balances or canceled movements',()=>{
 const f=makeForecast([headers],[ledgerHeader,movement('a','2026-12-20','Entrada',500),movement('b','2026-12-21','Salida',100),movement('c','2026-12-21','Entrada',900,'Cancelado'),movement('d','2026-12-21','Entrada',300,'Por revisar'),movement('e','2026-12-22','Entrada',700)],[planHeader,plan('2026-12-22',200,'Test')],now)
 assert.equal(f.actual.length,30);assert.equal(f.actual.at(-1).income,500);assert.equal(f.actual.at(-1).expense,100);assert.equal(f.pendingSettlement,0);assert.equal(f.unverifiedMovements,1)
 assert.equal(f.plans[0].amount,200)
 assert.equal(operationalToday(new Date('2026-12-22T02:00:00Z')),'2026-12-21')
})
test('reads valid three-column plans, flags invalid rows instead of showing false amounts',()=>{
 const p=readPlans([planHeader,plan('2026-12-22',200,'Test'),[],['bad',50,'test'],plan('2026-12-23',-1,'negative')])
 assert.equal(p.invalid,2);assert.deepEqual(p.plans,[{row:2,date:'2026-12-22',amount:200,concept:'Test'}])
})
test('create, update and remove only touch three allowed cells; stale edits and retry duplicates rejected',async()=>{
 const rows=[planHeader,plan('2026-12-22',100,'Original'),[],plan('2026-12-23',80,'Keep')]
 const patches=[]
 const tx={readTable:async t=>{assert.equal(t,'CASHFLOW_PRONOSTICO');return rows},commit:async p=>{patches.push(...p)}}
 const expense={date:'2026-12-24',amount:200,concept:'New'}
 await forecastAction(tx,{action:'cashflow.forecast.create',expense})
 assert.deepEqual(patches.pop(),{table:'CASHFLOW_PRONOSTICO',row:3,values:{A:serial(expense.date),B:200,C:'New'}})
 const expected={date:'2026-12-22',amount:100,concept:'Original'}
 await forecastAction(tx,{action:'cashflow.forecast.update',row:2,expense,expected})
 assert.equal(patches.pop().row,2)
 await assert.rejects(forecastAction(tx,{action:'cashflow.forecast.remove',row:2,expected:expense}),/cambió/)
 await assert.rejects(forecastAction(tx,{action:'cashflow.forecast.create',expense:expected}),/Ya existe/)
 await assert.rejects(forecastAction(tx,{action:'cashflow.forecast.create',expense:{...expense,date:'2026-02-30'}}),/fecha válida/)
 await assert.rejects(forecastAction(tx,{action:'cashflow.forecast.create',expense:{...expense,amount:-1}}),/monto positivo/)
 await forecastAction(tx,{action:'cashflow.forecast.remove',row:2,expected})
 const clear=patches.pop()
 assert.deepEqual(clear,{table:'CASHFLOW_PRONOSTICO',row:2,values:{A:null,B:null,C:null,D:null}})
 const meta=[{properties:{title:clear.table,sheetId:1,gridProperties:{rowCount:1000,columnCount:4}}}]
 assert.deepEqual(buildHmsUpdates(meta,[clear])[0].updateCells.rows,[{values:[{},{},{},{}]}])
 assert.throws(()=>buildHmsUpdates(meta,[{...clear,values:{E:1}}]),/sheet_protected_column/)
 assert.equal(patches.length,0)
})
test('client accumulation honors 30/60 days, anchors actual cash and counts today only once',async()=>{
 const source=readFileSync(new URL('../src/services/cashflowForecast.ts',import.meta.url),'utf8')
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 const {calculateForecast}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
 const f=makeForecast([headers,booking(),booking({id:'after30',arrival:'2027-02-01',departure:'2027-02-03',base:4000})],[ledgerHeader,movement('one','2026-12-21','Entrada',3000),movement('two','2026-12-20','Salida',1000)],[planHeader,plan('2026-12-20',250,'Late'),plan('2026-12-21',500,'Today'),plan('2027-02-01',900,'Later')],now)
 const a=calculateForecast(f,30,10000),b=calculateForecast(f,60,10000)
 assert.equal(a.todayBalance,10000);assert.equal(a.realIncome,0);assert.equal(a.realExpense,1000)
 assert.equal(a.chart[29].actual,10000);assert.equal(a.chart[29].forecast,10000);assert.equal(a.chart[30].forecast,9500)
 assert.equal(a.endBalance,24500);assert.equal(b.endBalance,27600);assert.equal(a.overdue,1)
 assert.equal(calculateForecast(f,30,null).todayBalance,-1000)
 assert.equal(calculateForecast(f,30,0).endBalance,14500)
})
function response(){return {statusCode:0,payload:null,setHeader(){},status(n){this.statusCode=n;return this},json(value){this.payload=value;return this}}}
test('API rejects anonymous and cross-origin mutation requests and stages only permitted actions',async()=>{
 const previous=process.env.HMS_SITE_PASSWORD;process.env.HMS_SITE_PASSWORD='test-only'
 process.env.HMS_SESSION_SECRET='test-only-session-secret-not-production'
 try{
  const headers={cookie:sessionCookie().split(';')[0],host:'hotel.example',origin:'https://hotel.example','sec-fetch-site':'same-origin'}
  let r=response();await handler({method:'GET',headers:{}},r);assert.equal(r.statusCode,401)
  r=response();await handler({method:'POST',headers:{...headers,origin:'https://other.example'},body:{action:'cashflow.forecast.create'}},r);assert.equal(r.statusCode,403)
  r=response();await handler({method:'POST',headers,body:{action:'cash.movement.create'}},r);assert.equal(r.statusCode,400)
 }finally{if(previous===undefined)delete process.env.HMS_SITE_PASSWORD;else process.env.HMS_SITE_PASSWORD=previous}
})
test('authenticated GET traverses real endpoint, Sheets batch read, schema and response',async()=>{
 const keys=['GCP_PROJECT_NUMBER','GCP_WORKLOAD_IDENTITY_POOL_ID','GCP_WORKLOAD_IDENTITY_PROVIDER_ID','GCP_SERVICE_ACCOUNT_EMAIL','GOOGLE_SPREADSHEET_ID','HMS_SITE_PASSWORD']
 const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]])),originalFetch=globalThis.fetch
 const calls=[]
 try{
  keys.forEach(k=>process.env[k]='test-value')
  globalThis.fetch=async(url,options)=>{
   calls.push({url:String(url),options})
   const data=calls.length===1?{access_token:'stub-sts'}:calls.length===2?{accessToken:'stub-access'}:{valueRanges:[{values:[headers]},{values:[ledgerHeader]},{values:[planHeader]}]}
   return {ok:true,json:async()=>data}
  }
  const r=response()
  await handler({method:'GET',headers:{cookie:sessionCookie().split(';')[0],'x-vercel-oidc-token':'stub'}},r)
  assert.equal(r.statusCode,200);assert.equal(r.payload.data.future.length,60)
  assert.deepEqual(new URL(calls[2].url).searchParams.getAll('ranges'),['RESERVAS!A1:AB','MOVIMIENTOS_CAJA!A5:U','CASHFLOW_PRONOSTICO!A1:D'])
  assert.deepEqual(JSON.parse(calls[1].options.body).scope,['https://www.googleapis.com/auth/spreadsheets.readonly'])
 }finally{globalThis.fetch=originalFetch;for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]}}
})
test('authenticated POST uses Sheets write scope and atomic forecast-only patch',async()=>{
 const keys=['GCP_PROJECT_NUMBER','GCP_WORKLOAD_IDENTITY_POOL_ID','GCP_WORKLOAD_IDENTITY_PROVIDER_ID','GCP_SERVICE_ACCOUNT_EMAIL','GOOGLE_SPREADSHEET_ID','HMS_SITE_PASSWORD']
 const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]])),originalFetch=globalThis.fetch
 const batches=[];let scope
 try{
  keys.forEach(k=>process.env[k]='test-value')
  globalThis.fetch=async(url,options)=>{
   const u=new URL(url)
   let data={}
   if(u.hostname==='sts.googleapis.com')data={access_token:'stub-sts'}
   else if(u.hostname==='iamcredentials.googleapis.com'){scope=JSON.parse(options.body).scope;data={accessToken:'stub-access'}}
   else if(u.pathname.endsWith(':batchUpdate'))batches.push(JSON.parse(options.body).requests)
   else if(u.pathname.endsWith('/values:batchGet'))data={valueRanges:u.searchParams.getAll('ranges').map(()=>({values:[planHeader]}))}
   else data={sheets:[{properties:{title:'HMS_SYNC_STATE',sheetId:99,gridProperties:{rowCount:10,columnCount:2}}},{properties:{title:'CASHFLOW_PRONOSTICO',sheetId:100,gridProperties:{rowCount:1000,columnCount:4}}}]}
   return {ok:true,json:async()=>data}
  }
  const r=response()
  await handler({method:'POST',headers:{cookie:sessionCookie().split(';')[0],'x-vercel-oidc-token':'stub',host:'hotel.example',origin:'https://hotel.example','sec-fetch-site':'same-origin'},body:{action:'cashflow.forecast.create',expense:{date:'2026-12-22',amount:100,concept:'Test fixture'}}},r)
  assert.equal(r.statusCode,200);assert.equal(r.payload.data.row,2)
  assert.deepEqual(scope,['https://www.googleapis.com/auth/spreadsheets'])
  assert.equal(batches.length,2)
  assert.equal(batches[1][0].updateCells.start.sheetId,100)
  assert.equal(batches[1][0].updateCells.rows[0].values.length,3)
  assert.equal(batches[1][1].deleteNamedRange.namedRangeId,batches[0][0].addNamedRange.namedRange.namedRangeId)
 }finally{globalThis.fetch=originalFetch;for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]}}
})
