import {HMS_TABLES,tableRange,validateHeader} from './hms-schema.mjs'
import {readSheets} from './google-sheets.mjs'
import {makeCash} from './cash-operations.mjs'
import {reservationForecastCollection,reservationForecastBankCollection,firstDataNet,FIRST_DATA_RATE} from './cashflow-data.mjs'

const P='CASHFLOW_PRONOSTICO',M='MOVIMIENTOS_CAJA',R='RESERVAS'
const EPOCH=Date.UTC(1899,11,30),DAY=86400000
const fail=message=>{throw Object.assign(Error(message),{domain:true})}
const present=v=>v!==null&&v!==undefined&&v!==''
const toDate=n=>{
 if(typeof n!=='number'||!Number.isFinite(n)||n<1||n>100000)return ''
 return new Date(EPOCH+Math.floor(n)*DAY).toISOString().slice(0,10)
}
const serial=s=>{
 if(typeof s!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(s))return null
 const n=(Date.parse(s+'T00:00:00Z')-EPOCH)/DAY
 return toDate(n)===s?n:null
}
const cents=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1e10&&Math.abs(v*100-Math.round(v*100))<.0001?Math.round(v*100):null
const concept=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=250?v.trim():null
export function settlementDate(n){const weekday=new Date(EPOCH+n*DAY).getUTCDay();return n+(weekday===5?3:weekday===6?2:1)}
const dateRange=(start,length)=>Array.from({length},(_,i)=>toDate(start+i))
export function operationalToday(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]))
 return parts.year+'-'+parts.month+'-'+parts.day
}

function parsePlan(r,row){
 const date=toDate(r[0]),amount=cents(r[1]),description=concept(r[2])
 return date&&serial(date)!==null&&Number.isInteger(r[0])&&amount!==null&&description!==null?{row,date,amount:amount/100,concept:description,...(r[3]==="Pagado"?{paid:true}:{})}:null
}
export function readPlans(rows){
 validateHeader(P,rows[0])
 const plans=[];let invalid=0
 rows.slice(1).forEach((r,i)=>{
  if(!r.some(present))return
  const plan=parsePlan(r,i+2)
  if(plan)plans.push(plan);else invalid++
 })
 return {plans:plans.sort((a,b)=>a.date.localeCompare(b.date)||a.row-b.row),invalid}
}

export function makeForecast(reservations,ledger,planRows,now=new Date()){
 validateHeader(R,reservations[0],'AB')
 validateHeader(M,ledger[0])
 const today=operationalToday(now),start=serial(today)
 const future=dateRange(start,60).map(date=>({date,receipts:0,excluded:0}))
 const actual=dateRange(start-29,30).map(date=>({date,income:0,expense:0}))
 const keys=new Map()
 for(const r of reservations.slice(1))if(present(r[0]))keys.set(String(r[0]),(keys.get(String(r[0]))??0)+1)
 let overdueReceivables=0,undatedReservations=0
 for(const r of reservations.slice(1)){
  if(!r.slice(0,23).some(present))continue
  const state=String(r[26]??'')+' '+String(r[16]??'')
  if(/cancel|no[ _-]?show|no se present/i.test(state))continue
  const arrival=toDate(r[6]),departure=toDate(r[7]),i=arrival?(serial(arrival)??-1)-start:NaN
  if(!arrival||!Number.isFinite(i)){if(present(r[0]))undatedReservations++;continue}
  if(i>=60)continue
  const actualState=/confirm|hosped|in_house|checked_in/i.test(state)&&!/salida|checked_out/i.test(state)
  if(i<0){
   // Historical collections are never silently moved forward.
   if(actualState&&keys.get(String(r[0]))===1&&(reservationForecastCollection(r.slice(6,28))??0)>0)overdueReceivables++
   continue
  }
  const pending=actualState&&keys.get(String(r[0]))===1&&departure>arrival&&typeof r[8]==='number'&&r[8]>0?reservationForecastBankCollection(r.slice(6,28)):null
  if(pending===null){future[i].excluded++;continue}
  {const j=settlementDate(start+i)-start;if(j<60)future[j].receipts+=Math.round(pending*100)}
 }
 const {cashMovements}=makeCash(ledger,[HMS_TABLES.CIERRES_CAJA.headers],now)
 let unverifiedMovements=0,pendingSettlement=0
 for(const m of cashMovements){
  const i=(serial(m.date)??-1)-(start-29)
  if(i>=actual.length)continue
  if(m.status!=='Registrado'){if(i>=0&&m.status!=='Anulado')unverifiedMovements++;continue}
  // Reservation payments are recorded before card fees; leave deposits,
  // transfers, cash, expenses and the actual ledger unchanged.
  const amount=Math.round((m.type==='Entrada'&&m.paymentMethod==='Tarjeta'&&m.reservationId?firstDataNet(m.amount):m.amount)*100)
  if(m.type==='Entrada'){
   const j=settlementDate(serial(m.date))-start
   if(j>0&&j<60){future[j].receipts+=amount;pendingSettlement+=amount}
   else if(j<=0&&j>=-29)actual[j+29].income+=amount
  }else if(i>=0)actual[i].expense+=amount
 }
 const {plans,invalid}=readPlans(planRows)
 return {today,firstDataRate:FIRST_DATA_RATE,pendingSettlement:pendingSettlement/100,actual:actual.map(d=>({...d,income:d.income/100,expense:d.expense/100})),future:future.map(d=>({...d,receipts:d.receipts/100})),plans,invalidPlans:invalid,undatedReservations,overdueReceivables,unverifiedMovements,generatedAt:now.toISOString()}
}
export async function readForecast(req){
 const [reservations,ledger,plans]=await readSheets(req,[tableRange(R,'AB'),tableRange(M),tableRange(P)])
 return makeForecast(reservations,ledger,plans)
}

function validateExpense(value){
 const date=serial(value?.date),amount=cents(value?.amount),description=concept(value?.concept)
 if(date===null||amount===null||!description)fail('Indica una fecha válida, un monto positivo de hasta dos decimales y un concepto.')
 return {date:toDate(date),amount:amount/100,concept:description}
}
const same=(a,b)=>a&&b&&a.date===b.date&&a.amount===b.amount&&a.concept===b.concept&&Boolean(a.paid)===Boolean(b.paid)
export async function forecastAction(tx,request){
 const rows=await tx.readTable(P)
 const {plans}=readPlans(rows)
 const action=request.action
 if(action==='cashflow.forecast.create'){
  const expense=validateExpense(request.expense)
  // A retry after a lost response must not add the same expense twice.
  if(plans.some(p=>same(p,expense)))fail('Ya existe un gasto con esa fecha, monto y concepto. Revisa la lista antes de duplicarlo.')
  let row=2
  while(row<=1000&&(rows[row-1]??[]).some(present))row++
  if(row>1000)fail('La hoja de pronóstico está llena.')
  await tx.commit([{table:P,row,values:{A:serial(expense.date),B:expense.amount,C:expense.concept}}])
  return {row,...expense}
 }
 if(!['cashflow.forecast.update','cashflow.forecast.remove'].includes(action))fail('Acción no permitida.')
 const row=request.row
 if(!Number.isInteger(row)||row<2||row>1000)fail('Fila inválida.')
 const expected={...validateExpense(request.expected),paid:request.expected?.paid===true}
 const current=plans.find(p=>p.row===row)
 if(!same(current,expected))fail('El gasto cambió o ya no existe. Actualiza la lista antes de continuar.')
 if(action==='cashflow.forecast.remove'){
  await tx.commit([{table:P,row,values:{A:null,B:null,C:null,D:null}}])
  return {row,removed:true}
 }
 const expense={...validateExpense(request.expense),paid:request.expense?.paid===true}
 if(plans.some(p=>p.row!==row&&same(p,expense)))fail('Ya existe un gasto con esa fecha, monto y concepto.')
 if(!same(current,expense))await tx.commit([{table:P,row,values:{A:serial(expense.date),B:expense.amount,C:expense.concept,D:expense.paid?"Pagado":null}}])
 return {row,...expense}
}
