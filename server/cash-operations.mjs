import {checkoutCleaningPatches} from './operation-data.mjs'
import {HMS_TABLES,HMS_CONFIG_RANGES,tableRange,validateHeader} from './hms-schema.mjs'
import {makeReservations} from './reservations-data.mjs'
import {readSheets} from './google-sheets.mjs'
const R='RESERVAS',M='MOVIMIENTOS_CAJA',C='CIERRES_CAJA'
const EPOCH=Date.UTC(1899,11,30),DAY=86400000
const fail=message=>{throw Object.assign(new Error(message),{domain:true})}
const requireThat=(condition,message)=>{if(!condition)fail(message)}
const present=v=>v!==undefined&&v!==null&&v!==''
const dateKey=n=>typeof n==='number'&&Number.isFinite(n)?new Date(EPOCH+Math.floor(n)*DAY).toISOString().slice(0,10):''
const serial=s=>{requireThat(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s),'Fecha inválida.');const n=(Date.parse(s+'T00:00:00Z')-EPOCH)/DAY;requireThat(Number.isFinite(n)&&dateKey(n)===s,'Fecha inválida.');return n}
const clock=now=>{const f=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));const day=serial(f.year+'-'+f.month+'-'+f.day);return {day,stamp:day+(+f.hour*3600+ +f.minute*60+ +f.second)/86400}}
const instant=n=>typeof n==='number'&&Number.isFinite(n)?new Date(EPOCH+Math.round(n*DAY)+5*3600000).toISOString():undefined
const cents=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e10&&Math.abs(n*100-Math.round(n*100))<0.0001?Math.round(n*100):null
const money=(n,positive=false)=>{const c=cents(n);requireThat(c!==null&&(!positive||c>0),'Monto inválido.');return c}
const str=(v,max=250)=>{requireThat(typeof v==='string'&&v.trim().length>0&&v.trim().length<=max,'Campo de texto inválido.');return v.trim()}
const id=v=>{requireThat(typeof v==='string'&&/^HMS-(?:PAGO|CASH)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),'Identificador inválido.');return v}
const methods=['Efectivo','Tarjeta','Transferencia']
const active=v=>/^(sí|si|true|1)$/i.test(String(v))
const mapping={
 'Pago de reserva':['Alojamiento','Reservas','Entrada'],
 'Anticipo de reserva':['Alojamiento','Reservas','Entrada'],
 'Venta de restaurante':['Alimentos y bebidas','Restaurante','Entrada'],
 'Otro ingreso':['Otros ingresos','Recepción','Entrada'],
 'Agua':['Agua','Administración','Salida'],
 'Cocina':['Cocina','Restaurante','Salida'],
 'Restaurante':['Cocina','Restaurante','Salida'],
 'Depósito':['Depósitos y retiros','Administración','Entrada'],
 'Comisiones':['Comisiones','Administración','Salida'],
 'Gasto externo':['Gasto externo','Administración','Salida'],
 'Luz':['Luz','Administración','Salida'],
 'Salarios':['Nómina y honorarios','Administración','Salida'],
 'Mantenimiento':['Mantenimiento y reparaciones','Mantenimiento','Salida'],
 'Lavandería':['Lavandería','Lavandería','Salida'],
 'Servicios':['Servicios públicos','Administración','Salida'],
 'Gastos externos':['Otros gastos','Administración','Salida'],
 'Retiro de efectivo':['Depósitos y retiros','Administración','Salida'],
 'Otro gasto':['Otros gastos','Otros','Salida'],
 'Compra de inventario':['Compras de insumos','Administración','Salida'],
 'Reembolso':['Reembolsos','Recepción','Salida'],
 'Cobro de tour':['Tours y excursiones','Recepción','Entrada'],
}
const independent=['Depósito','Restaurante','Venta de restaurante','Otro ingreso','Agua','Cocina','Comisiones','Gasto externo','Lavandería','Luz','Mantenimiento','Otro gasto','Salarios','Servicios','Gastos externos','Retiro de efectivo']
const metadata=r=>{try{return JSON.parse(r[15])??{}}catch{return {}}}
const category=r=>{const tag=metadata(r).category;if(mapping[tag]?.[0]===r[4])return tag;if(r[4]==='Comisiones bancarias')return 'Comisiones';if(Object.hasOwn(mapping,r[4]))return r[4];return (r[4]==='Otros gastos'?'Otro gasto':Object.keys(mapping).find(k=>mapping[k][0]===r[4]&&mapping[k][2]===r[3]))??'Sin clasificar'}
const closed=r=>['Cerrado','Revisado'].includes(r?.[17])
const rowIndex=(rows,table,i)=>HMS_TABLES[table].headerRow+i
function unique(rows,predicate){const matches=rows.map((r,i)=>({r,i})).filter(({i,r})=>i>0&&predicate(r));requireThat(matches.length<=1,'Registros duplicados en la hoja; se requiere conciliación.');return matches[0]}
function slot(rows,table){const writable=HMS_TABLES[table].writable.map(c=>c.charCodeAt(0)-65);for(let i=1;i<=1000-HMS_TABLES[table].headerRow;i++){const r=rows[i]??[];if(writable.every(j=>!present(r[j])))return rowIndex(rows,table,i)}fail('La hoja de Caja está llena. Amplía sus fórmulas antes de continuar.')}
function dayRow(rows,day){const found=unique(rows,r=>present(r[0])&&r[1]===day);if(found)requireThat(['Abierto','Cerrado','Revisado'].includes(found.r[17]),'Estado de cierre desconocido.');return found}
function openDay(rows,day){requireThat(!closed(dayRow(rows,day)?.r),'El día está cerrado.')}
function configCategory(config,cat,type,method){const canonical=mapping[cat]?.[0];const c=config.categories.slice(1).find(r=>r[1]===canonical&&active(r[5])&&(r[2]===type||r[2]==='Ambos'));requireThat(c&&config.departments.slice(1).some(r=>r[1]===c[3]&&active(r[3])),'Categoría o departamento no activo en CONFIGURACION.');requireThat(methods.includes(method)&&config.methods.slice(1).some(r=>r[0]===method&&active(r[2])),'Método de pago no activo.');return [canonical,c[3]]}
async function config(tx){const [categories,departments,methods]=await tx.readRanges([HMS_CONFIG_RANGES.financialCategories,HMS_CONFIG_RANGES.departments,HMS_CONFIG_RANGES.paymentMethods]);return {categories,departments,methods}}
function reservation(rows,key){str(key,200);const found=unique(rows,r=>r[0]===key);requireThat(found,'Reserva no encontrada.');const data=makeReservations([rows[0],found.r]).reservations[0];requireThat(data,'Reserva inválida.');return {...found,data}}
function movementValues({mid,stamp,day,type,canonical,department,description,method,amount,key,principal,meta}){return {A:mid,B:stamp,C:day,D:type,E:canonical,F:department,G:description,H:method,I:amount,J:key??null,M:principal.id,N:'Activo',P:JSON.stringify(meta),Q:stamp,U:'Manual'}}
function checkLinkedExisting(existing,request,amount,{refund,cat,description,refundDay}){
 const r=existing.r,meta=metadata(r)
 requireThat(r[9]===request.reservationKey&&cents(r[8])===amount&&r[7]===request.method&&category(r)===cat&&r[3]===(refund?'Salida':'Entrada')&&r[13]==='Activo'&&Number.isSafeInteger(meta.paidBefore)&&Number.isSafeInteger(meta.paidAfter)&&meta.paidBefore>=0&&meta.paidAfter>=0&&Math.abs(meta.paidAfter-meta.paidBefore)===amount&&(refund?meta.paidAfter<meta.paidBefore&&r[6]===description&&r[2]===refundDay:meta.paidAfter>meta.paidBefore),'ID de movimiento existente requiere conciliación; no repetir la operación.')
}
export async function reservationAction(tx,request,principal,now=new Date()){
 const rows=await tx.readTable(R),res=reservation(rows,request.reservationKey),{day,stamp}=clock(now)
 if(['reservations.payment','reservations.refund'].includes(request.action)){
  const refund=request.action==='reservations.refund',type=refund?'Salida':'Entrada'
  const amount=money(request.amount,true),mid=id(refund?request.refundId:request.paymentId),cat=refund?'Reembolso':request.category??'Pago de reserva'
  requireThat(refund||['Pago de reserva','Anticipo de reserva'].includes(cat),'Categoría de pago inválida.')
  const description=refund?str(request.reason,500):cat+' '+request.reservationKey
  const refundDay=refund?serial(request.date):null
  if(refund)requireThat(request.confirmed===true,'Confirma que el importe fue devuelto realmente.')
  const ledger=await tx.readTable(M),closures=await tx.readTable(C)
  makeCash(ledger,closures,now)
  const duplicate=unique(ledger,r=>r[0]===mid)
  if(duplicate){checkLinkedExisting(duplicate,request,amount,{refund,cat,description,refundDay});return res.data}
  if(refund)requireThat(refundDay===day,'Los reembolsos se registran en la fecha operativa actual.')
  requireThat(refund?res.data.status!=='Desconocido':!['Cancelada','No show','Desconocido'].includes(res.data.status),refund?'Estado de reserva no reconocido; concilia antes de reembolsar.':'No se puede cobrar esta reserva.')
  const paid=cents(res.r[21]),total=cents(res.r[20]),balance=cents(res.r[22])
  requireThat(paid!==null&&total!==null&&balance!==null&&paid+balance===total,'Saldo histórico sin conciliar; revisa RESERVAS antes de registrar el movimiento.')
  requireThat(amount<=(refund?paid:balance),refund?'El reembolso supera el monto pagado.':'El pago supera el saldo pendiente.')
  openDay(closures,day)
  const [canonical,department]=configCategory(await config(tx),cat,type,request.method)
  const nextPaid=paid+(refund?-amount:amount),nextBalance=balance+(refund?amount:-amount)
  await tx.commit([{table:R,row:rowIndex(rows,R,res.i),values:{V:nextPaid/100,W:nextBalance/100,Z:stamp}},{table:M,row:slot(ledger,M),values:movementValues({mid,stamp,day,type,canonical,department,description,method:request.method,amount:amount/100,key:request.reservationKey,principal,meta:{category:cat,paidBefore:paid,paidAfter:nextPaid}})}])
  return {...res.data,paid:nextPaid/100,sourceBalance:nextBalance/100,paymentKnown:true}
 }
 requireThat(request.action==='reservations.update','Acción no permitida.')
 const changes=request.changes;requireThat(changes&&typeof changes==='object'&&!Array.isArray(changes)&&Object.keys(changes).length&&Object.keys(changes).every(k=>['roomNumber','status'].includes(k)),'Campos no permitidos.')
 const values={Z:stamp},result={...res.data}
 if(Object.hasOwn(changes,'roomNumber')){
  requireThat(res.data.roomCount===1&&!res.data.multiRoom&&!['Cancelada','No show','Salida','Desconocido'].includes(res.data.status),'La reserva no permite asignación individual.')
  const desired=changes.roomNumber
  requireThat(desired===null||typeof desired==='string','Habitación inválida.')
  if(desired){
   const [rooms]=await tx.readRanges([HMS_CONFIG_RANGES.rooms])
   requireThat(rooms.slice(1).some(r=>r[0]===desired&&r[1]===res.data.roomType&&active(r[4])),'Habitación no activa o de categoría distinta.')
   requireThat(!rows.slice(1).some((r,i)=>i+1!==res.i&&r[0]&&!/cancel|no[ _-]?show/i.test(String(r[16]))&&r[6]<res.r[7]&&r[7]>res.r[6]&&String(r[30]||r[12]||'').replace(/NAY\(1\)/g,'NAY-17').replace(/([A-Z]+)(\d+)/g,'$1-$2').split(/[,;|]/).map(s=>s.trim()).includes(desired)),'Habitación ocupada por otra reserva en esas fechas.')
  }
  values.M=desired?desired==='NAY-17'?'NAY(1)':desired.replace('-',''):null
  result.roomNumber=desired||undefined;result.assignedRooms=desired?[desired]:[]
 }
 if(Object.hasOwn(changes,'status')){
  const target=changes.status,raw={Hospedado:'in_house',Salida:'checked_out'}
  requireThat((target==='Hospedado'&&['Confirmada','Hospedado'].includes(res.data.status))||(target==='Salida'&&['Hospedado','Salida'].includes(res.data.status)),'Transición de estado no permitida.')
  if(target==='Hospedado')requireThat(result.roomNumber||result.assignedRooms.length,'Asigna una habitación antes del check-in.')
  values.Q=raw[target];result.status=target
 }
 const patches=[{table:R,row:rowIndex(rows,R,res.i),values}]
 if(result.status==='Salida'&&res.data.status!=='Salida')patches.push(...await checkoutCleaningPatches(tx,result.assignedRooms,principal,now,request.reservationKey))
 await tx.commit(patches);return result
}
export function makeCash(ledger,closures,now=new Date()){
 const ids=new Set(),dates=new Set(),cashMovements=[],cashDays=[]
 for(const r of ledger.slice(1)){
  if(!r[0]){requireThat(!r.some(present),'Movimiento de Caja sin identificador.');continue}
  const date=dateKey(r[2]),amount=cents(r[8]);requireThat(date&&amount!==null&&amount>0&&['Entrada','Salida'].includes(r[3])&&!ids.has(r[0]),'Movimiento de Caja inválido o duplicado.')
  ids.add(r[0]);const cat=category(r),time=instant(r[1])
  cashMovements.push({id:String(r[0]),date,time:time?new Intl.DateTimeFormat('es-MX',{timeZone:'America/Cancun',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(time)):'—',type:r[3],amount:amount/100,paymentMethod:methods.includes(r[7])?r[7]:'Sin registro',area:mapping[cat]?.[1]??'Otros',category:cat,description:String(r[6]||cat),status:r[13]==='Activo'?'Registrado':r[13]==='Cancelado'?'Anulado':'Por revisar',createdBy:r[12]==='USR-OWNER'?'Cuenta principal':String(r[12]||'Sin registro'),reservationId:r[9]||undefined,tourId:r[10]||undefined,purchaseId:r[11]||undefined,annulledBy:r[17]||undefined,annulledAt:instant(r[18])})
 }
 for(const r of closures.slice(1)){
  if(!r[0]){requireThat(![1,2,6,15,16,17,18,19].some(i=>present(r[i])),'Cierre de Caja sin identificador.');continue}
  const date=dateKey(r[1]);requireThat(date&&!dates.has(date)&&['Abierto','Cerrado','Revisado'].includes(r[17]),'Cierre de Caja inválido o duplicado.')
  dates.add(date);cashDays.push({date,openingCash:cents(r[2])===null?0:r[2],openingKnown:cents(r[2])!==null,countedCash:cents(r[6])===null?undefined:r[6],closed:closed(r),closeId:String(r[0])})
 }
 return {cashMovements,cashDays,generatedAt:now.toISOString()}
}
// Gerencia receives today's operational records, never the historic bank ledger.
export function cashForPrincipal(snapshot,principal){
 if(principal?.role!=='Gerencia')return snapshot
 const today=dateKey(clock(new Date(snapshot.generatedAt)).day)
 return {...snapshot,cashMovements:snapshot.cashMovements.filter(m=>m.date===today),cashDays:snapshot.cashDays.filter(d=>d.date===today)}
}
export async function readCash(req,principal){const [ledger,closures]=await readSheets(req,[tableRange(M),tableRange(C)]);validateHeader(M,ledger[0]);validateHeader(C,closures[0]);return cashForPrincipal(makeCash(ledger,closures),principal)}
export async function cashAction(tx,request,principal,now=new Date()){
 const ledger=await tx.readTable(M),closures=await tx.readTable(C),{day:today,stamp}=clock(now)
 makeCash(ledger,closures,now)
 if(request.action==='cash.movement.create'){
  const m=request.movement??{},mid=id(request.movementId),day=serial(m.date),amount=money(m.amount,true),description=str(m.description,500)
  requireThat(day<=today,'No se registran movimientos futuros.')
  requireThat(independent.includes(m.category)&&mapping[m.category][2]===m.type,'Movimiento requiere su módulo de origen.')
  const duplicate=unique(ledger,r=>r[0]===mid)
  if(duplicate){const r=duplicate.r;requireThat(r[2]===day&&r[3]===m.type&&category(r)===m.category&&r[6]===description&&r[7]===m.paymentMethod&&cents(r[8])===amount&&r[13]==='Activo'&&!r[9]&&!r[10]&&!r[11],'ID de movimiento existente requiere conciliación.');return {movementId:mid,duplicate:true}}
  requireThat(principal?.role!=='Gerencia'||day===today,'Gerencia solo puede registrar movimientos de hoy.')
  openDay(closures,day)
  const [canonical,department]=configCategory(await config(tx),m.category,m.type,m.paymentMethod)
  await tx.commit([{table:M,row:slot(ledger,M),values:movementValues({mid,stamp,day,type:m.type,canonical,department,description,method:m.paymentMethod,amount:amount/100,principal,meta:{category:m.category}})}])
  return {movementId:mid,duplicate:false}
 }
 if(request.action==='cash.movement.annul'){
  const mid=str(request.movementId,200),reason=str(request.reason),found=unique(ledger,r=>r[0]===mid)
  requireThat(found&&(principal?.role!=='Gerencia'||found.r[2]===today),'Movimiento no encontrado en la fecha operativa.')
  const r=found.r,cat=category(r)
  const linkedPayment=Boolean(r[9])&&!r[10]&&!r[11]&&r[3]==='Entrada'&&['Pago de reserva','Anticipo de reserva'].includes(cat)
  requireThat(r[20]==='Manual'&&(linkedPayment||(!r[9]&&!r[10]&&!r[11]&&independent.includes(cat))),'Anula desde el módulo de origen.')
  const rows=linkedPayment?await tx.readTable(R):null,res=linkedPayment?reservation(rows,r[9]):null
  if(r[13]==='Cancelado')return {movementId:mid,duplicate:true,...(res?{reservation:res.data}:{})}
  requireThat(r[13]==='Activo','Estado de movimiento inválido.');openDay(closures,r[2])
  const patches=[{table:M,row:rowIndex(ledger,M,found.i),values:{N:'Cancelado',Q:stamp,R:principal.id,S:stamp,T:reason}}]
  if(res){
   const m=metadata(r),amount=cents(r[8]),paid=cents(res.r[21]),total=cents(res.r[20]),balance=cents(res.r[22])
   requireThat(Number.isSafeInteger(m.paidBefore)&&m.paidBefore>=0&&Number.isSafeInteger(m.paidAfter)&&amount!==null&&m.paidAfter-m.paidBefore===amount,'Pago sin historial verificable; requiere conciliación.')
   requireThat(paid!==null&&total!==null&&balance!==null&&paid+balance===total&&paid===m.paidAfter,'El saldo cambió desde este pago; requiere conciliación.')
   requireThat(typeof r[1]==='number'&&!ledger.slice(1).some(other=>other[0]!==mid&&other[9]===r[9]&&other[13]!=='Cancelado'&&(typeof other[1]!=='number'||other[1]>=r[1])),'Existen movimientos posteriores o simultáneos; anula primero el más reciente.')
   const nextPaid=m.paidBefore,nextBalance=total-nextPaid
   patches.push({table:R,row:rowIndex(rows,R,res.i),values:{V:nextPaid/100,W:nextBalance/100,Z:stamp}})
   await tx.commit(patches)
   return {movementId:mid,duplicate:false,reservation:{...res.data,paid:nextPaid/100,sourceBalance:nextBalance/100,paymentKnown:true}}
  }
  await tx.commit(patches);return {movementId:mid,duplicate:false}
 }
 const day=serial(request.date);requireThat(day<=today,'Fecha futura no permitida.');requireThat(principal?.role!=='Gerencia'||day===today,'Gerencia solo puede modificar la Caja de hoy.');const found=dayRow(closures,day),row=found?.r
 if(request.action==='cash.day.save'){
  requireThat(Object.hasOwn(request,'openingCash')||Object.hasOwn(request,'countedCash'),'No hay campos de caja.')
  openDay(closures,day)
  const values=found?{}:{A:'HMS-CIERRE-'+request.date,B:day,R:'Abierto'}
  if(Object.hasOwn(request,'openingCash'))values.C=money(request.openingCash)/100
  if(Object.hasOwn(request,'countedCash'))values.G=money(request.countedCash)/100
  requireThat(cents(values.C??row?.[2])!==null,'Registra primero el fondo inicial.')
  await tx.commit([{table:C,row:found?rowIndex(closures,C,found.i):slot(closures,C),values}]);return {date:request.date,saved:true}
 }
 requireThat(request.action==='cash.day.close','Acción no permitida.')
 requireThat(found,'Registra apertura y conteo antes de cerrar.')
 if(closed(row))return {date:request.date,closed:true}
 const opening=cents(row[2]),counted=cents(row[6]);requireThat(opening!==null&&counted!==null,'Registra apertura y conteo antes de cerrar.')
 let expected=opening
 for(const r of ledger.slice(1).filter(r=>r[0]&&r[2]===day&&r[13]!=='Cancelado')){
  requireThat(r[13]==='Activo'&&methods.includes(r[7])&&cents(r[8])!==null,'Movimiento sin conciliar en el día.')
  if(r[7]==='Efectivo')expected+=(r[3]==='Entrada'?1:-1)*cents(r[8])
 }
 const difference=(counted-expected)/100
 const note=typeof request.note==='string'?request.note.trim():''
 requireThat(note.length<=500,'Nota demasiado larga.')
 requireThat(difference===0||(request.acceptDifference===true&&note),'Confirma y explica la diferencia de efectivo.')
 await tx.commit([{table:C,row:rowIndex(closures,C,found.i),values:{P:principal.id,Q:stamp,R:'Cerrado',T:note||null}}]);return {date:request.date,closed:true,difference}
}
