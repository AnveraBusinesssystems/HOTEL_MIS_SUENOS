// Forecast by stay month, not a bank statement. All OTA rules are scenarios
// until reconciled against individual settlement statements.
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null
const round=v=>Math.round((v+Number.EPSILON)*100)/100
export const FIRST_DATA_RATE=0.0377
// The observed rate is a settlement estimate, not a contractual tariff.
export const firstDataNet=amount=>Math.round(Math.round(amount*100)*(10000-Math.round(FIRST_DATA_RATE*10000))/10000)/100
const usesFirstData=name=>name==='Expedia'||name==='Agoda'
const epoch=Date.UTC(1899,11,30),day=86400000
const empty=()=>({reservations:0,revenue:0,taxes:0,gross:0,modeledRevenue:0,modeledGross:0,commission:0,commissionVat:0,withheldVat:0,withheldIsr:0,withheldOther:0,withheldCommission:0,collect:0,processorFee:0,bankCollect:0,bankAvailable:0,reserveCommission:0,reserveTax:0,available:0,unmodeledRevenue:0,unmodeledGross:0,review:0})
const names=['Expedia','Agoda','Airbnb','Directo','Booking','Otros']
const channel=v=>{const s=String(v??'').toLowerCase();return /expedia/.test(s)?'Expedia':/agoda|priceline/.test(s)?'Agoda':/airbnb/.test(s)?'Airbnb':/booking/.test(s)?'Booking':/direct|walk.in/.test(s)?'Directo':'Otros'}
// Apply the same OTA scenario to both the stay-period and arrival-period views.
function addReservation(g,r,f,name){
  const base=finite(r[11]),tax=finite(r[12]),extras=finite(r[13])??0,total=finite(r[14])
  g.reservations++;g.revenue+=(base??0)*f;g.taxes+=(tax??0)*f;g.gross+=(total??((base??0)+(tax??0)+extras))*f
  // Missing taxes and OTA net vs gross
  // ambiguity must not be silently treated as a verified payout.
  const unknown=()=>{g.review++;g.unmodeledRevenue+=(base??0)*f;g.unmodeledGross+=(total??((base??0)+(tax??0)+extras))*f}
  if(base===null||base<0||tax===null||tax<0||total===null||Math.abs(total-base-tax-extras)>.15||Math.abs(extras)>.01||name==='Booking'||name==='Otros'||(name!=='Directo'&&name!=='Expedia'&&base>0&&Math.abs(tax/base-.21)>.005)){unknown();return}
  // Expedia forecast uses 21% guest tax on recorded room revenue, not Cloudbeds added taxes.
  const b=base*f,t=name==='Expedia'?b*.21:tax*f, gross=name==='Expedia'?b+t:total*f
  let commission=0,commissionVat=0,withheldVat=0,withheldIsr=0,withheldOther=0,withheldCommission=0,reserveCommission=0,reserveTax=t
  if(name==='Expedia'){commission=b*.21;commissionVat=commission*.16;withheldVat=b*.16;withheldIsr=b*.025;reserveCommission=commission+commissionVat;reserveTax=Math.max(0,t-withheldVat)}
  if(name==='Agoda'){commission=b*.22;withheldCommission=commission}
  // Airbnb assumption: platform deducts commission and IVA; ISR and any other
  // deductions are not yet confirmed. Scenario retains remaining guest taxes.
  if(name==='Airbnb'){commission=b*.16;withheldCommission=commission;withheldVat=b*.16;reserveTax=Math.max(0,t-withheldVat)}
  const collect=gross-withheldVat-withheldIsr-withheldOther-withheldCommission
  const available=collect-reserveCommission-reserveTax
  // Apply the processor only to modeled merchant-collected OTA payouts.
  const bankCollect=usesFirstData(name)?firstDataNet(collect):collect
  const processorFee=collect-bankCollect
  const bankAvailable=bankCollect-reserveCommission-reserveTax
  const vals={modeledRevenue:b,modeledGross:gross,commission,commissionVat,withheldVat,withheldIsr,withheldOther,withheldCommission,collect,processorFee,bankCollect,bankAvailable,reserveCommission,reserveTax,available}
  for(const [k,v] of Object.entries(vals))g[k]+=v
  return collect
}
export function makeCashflow(rows,period,summaryRevenue=null){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw Error('period')
 const headers={0:'Entrada',1:'Salida',2:'Noches de estancia',9:'Canal',10:'Estado',11:'Ingreso de habitación',12:'Impuestos',13:'Cargos / Extras',14:'Total de reserva',15:'Monto pagado',16:'Saldo',20:'Estado normalizado',21:'Canal normalizado'}
 for(const [i,h] of Object.entries(headers))if(rows[0]?.[i]!==h)throw Error('sheet_schema')
 const start=(Date.parse(period+'-01T00:00:00Z')-epoch)/day
 const end=(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),1)-epoch)/day
 const groups=Object.fromEntries(names.map(n=>[n,empty()]))
 const arrivals=Array.from({length:end-start},(_,i)=>({date:new Date(epoch+(start+i)*day).toISOString().slice(0,10),...empty(),pendingBalance:0,balanceUnknown:0,pendingCollect:0,pendingBankCollect:0,pendingCollectUnknown:0}))
 for(const r of rows.slice(1)){
  if(/cancel|no[ _-]?show|no se present/i.test(String(r[20]??'')+' '+String(r[10]??'')))continue
  const a=finite(r[0]),z=finite(r[1]),n=finite(r[2])
  if(a===null||z===null||!n||n<0)continue
  const name=channel(r[21]||r[9])
  if(Math.floor(a)>=start&&Math.floor(a)<end){
   const daily=arrivals[Math.floor(a)-start]
   const collect=addReservation(daily,r,1,name)
   const balance=finite(r[16]),paid=finite(r[15]),total=finite(r[14])
   if(balance===null)daily.balanceUnknown++
   else daily.pendingBalance+=Math.max(0,balance)
   // Registered balances are gross. Allocate the modeled collection to the unpaid
   // fraction of a reservation; never treat missing payment data as confirmed debt.
   if(collect!==undefined&&total!==null&&total>0){
    const outstanding=balance??(paid===null?null:total-paid)
    if(outstanding===null)daily.pendingCollectUnknown++
    else {
     const pending=Math.max(0,collect)*Math.min(1,Math.max(0,outstanding)/total)
     daily.pendingCollect+=pending
     daily.pendingBankCollect+=usesFirstData(name)?firstDataNet(pending):pending
    }
   }
  }
  const overlap=Math.max(0,Math.min(Math.floor(z),end)-Math.max(Math.floor(a),start))
  if(!overlap)continue
  addReservation(groups[name],r,overlap/n,name)
 }
 const channels=names.map(name=>({name,...Object.fromEntries(Object.entries(groups[name]).map(([k,v])=>[k,round(v)]))}))
 const totals=Object.fromEntries(Object.keys(empty()).map(k=>[k,round(names.reduce((s,name)=>s+groups[name][k],0))]))
 const arrivalTotals=Object.fromEntries(['reservations','gross','collect','processorFee','bankCollect','bankAvailable','available','unmodeledGross','review','pendingBalance','balanceUnknown','pendingCollect','pendingBankCollect','pendingCollectUnknown'].map(k=>[k,round(arrivals.reduce((s,d)=>s+d[k],0))]))
 const dailyArrivals=arrivals.map(d=>({date:d.date,...Object.fromEntries(Object.keys(arrivalTotals).map(k=>[k,round(d[k])]))}))
 return {period,firstDataRate:FIRST_DATA_RATE,channels,totals,dailyArrivals,arrivalTotals,summaryRevenue,delta:summaryRevenue===null?null:round(totals.revenue-summaryRevenue),generatedAt:new Date().toISOString()}
}

// Pending cash, not gross receivables or accounting provisions. r is RESERVAS G:AB.
export function reservationForecastCollection(r){
 const total=finite(r[14]),paid=finite(r[15]),balance=finite(r[16])
 if(total===null||total<0||paid!==null&&paid<0||balance!==null&&balance<0)return null
 if(paid===null&&balance===null)return null
 const outstanding=balance??(total-paid)
 const paidRecorded=paid??(total-balance)
 if(outstanding<-.015||paidRecorded<-.015||outstanding>total+.015||paidRecorded>total+.015||Math.abs(total-paidRecorded-outstanding)>.015)return null
 if(outstanding<=.005)return 0
 const collect=addReservation(empty(),r,1,channel(r[21]||r[9]))
 if(collect===undefined)return null
 // Withheld taxes may leave a gross balance even after the net settlement has
 // been completely received. Do not project that difference as another payment.
 return round(Math.max(0,Math.min(outstanding,collect-paidRecorded)))
}

// Keep the tracked reservation balance gross of the card processor. The bank
// forecast deducts the estimated rate only when the expected payout uses it.
export function reservationForecastBankCollection(r){
 const pending=reservationForecastCollection(r)
 if(pending===null)return null
 return usesFirstData(channel(r[21]||r[9]))?firstDataNet(pending):pending
}
