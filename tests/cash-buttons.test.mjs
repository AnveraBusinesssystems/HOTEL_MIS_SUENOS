import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
const noop=()=>{}
test('Caja renders entry and expense buttons enabled without an initial read, but protects closed days and existing records',async()=>{
 const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
 try{
  const {CashView,MovementDialog,expenseCategories}=await vite.ssrLoadModule('/src/components/CashView.tsx')
  assert.deepEqual(expenseCategories,['Agua','Cocina','Comisiones','Gasto externo','Lavandería','Luz','Mantenimiento','Otro gasto','Reembolso','Restaurante','Salarios','Servicios'])
  assert.deepEqual(expenseCategories,[...expenseCategories].sort((a,b)=>a.localeCompare(b,'es')))
  const draft={type:'Salida',amount:'50',paymentMethod:'Efectivo',category:'Reembolso',description:'Refund',reservationId:'CB|1',confirmedRefund:false,purchaseRequestId:'',supplier:'',place:'',purchaseItems:[]}
  const reservation={subReservationId:'CB|1',id:'1',guestName:'Huésped',checkIn:'2026-12-19',checkOut:'2026-12-20',total:100,paid:100}
  const dialog=confirmedRefund=>renderToStaticMarkup(React.createElement(MovementDialog,{draft:{...draft,confirmedRefund},reservations:[],refundableReservations:[reservation],inventory:[],error:'',saving:false,canWrite:true,inventoryReady:false,onChange:noop,onSwitchType:noop,onClose:noop,onSave:noop}))
  assert.match(dialog(false),/disabled="">Registrar reembolso/)
  assert.doesNotMatch(dialog(true),/disabled="">Registrar reembolso/)
  assert.match(dialog(true),/Máximo a devolver/)
  const props={role:'Dueño',reservations:[],movements:[],days:[],inventory:[],purchaseRequests:[],
    canWrite:true,readReady:false,readLoading:false,readError:'Lectura interrumpida',
    onRetryRead:noop,inventoryReady:false,onNotify:noop,onPurchaseRequestOpened:noop}
  const render=overrides=>renderToStaticMarkup(React.createElement(CashView,{...props,...overrides}))
  const newButton=(html,type)=>html.match(new RegExp('<button[^>]*class="cash-add '+type+'"[^>]*>'))?.[0]
  const initial=render({})
  assert.ok(newButton(initial,'expense'))
  assert.doesNotMatch(newButton(initial,'expense'),/disabled/)
  assert.doesNotMatch(newButton(initial,'income'),/disabled/)
  assert.match(initial,/Reintentar consulta/)
  assert.match(initial,/Lectura interrumpida/)
  assert.match(initial,/<button disabled="">Guardar fondo/)
  const connected=render({readReady:true,readError:''})
  assert.doesNotMatch(newButton(connected,'expense'),/disabled/)
  assert.doesNotMatch(connected,/<button disabled="">Guardar fondo/)
  const date=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]))
  const closed=render({readReady:true,days:[{date:date.year+'-'+date.month+'-'+date.day,openingCash:0,closed:true}]})
  assert.match(newButton(closed,'expense'),/disabled/)
  assert.match(newButton(closed,'income'),/disabled/)
  const today=date.year+'-'+date.month+'-'+date.day
  const movement=(id,type,paymentMethod,amount,description,category)=>({id,date:today,time:'12:00',type,paymentMethod,amount,description,category,area:'Administración',createdBy:'Cuenta principal',status:'Registrado'})
  const movements=[
   movement('CASH-1','Entrada','Efectivo',1000,'Entrada efectivo','Otro ingreso'),
   movement('CASH-2','Salida','Efectivo',200,'Gasto efectivo','Agua'),
   movement('BANK-1','Entrada','Tarjeta',9000,'Entrada tarjeta','Otro ingreso'),
   movement('BANK-2','Salida','Transferencia',700,'Gasto transferencia','Comisiones'),
   movement('UNASSIGNED','Salida','Sin registro',50,'Gasto desconocido','Luz'),
  ]
  const owner=render({readReady:true,readError:'',movements})
  assert.match(owner,/<td>Banco<\/td>/);assert.match(owner,/<td>Combinado<\/td>/)
  assert.match(owner,/10,000/);assert.match(owner,/Entrada tarjeta/)
  const yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10)
  const history={...movement('OLD-BANK','Salida','Tarjeta',30000,'Gasto ayer','Comisiones'),date:yesterday}
  const manager=render({role:'Gerencia',readReady:true,readError:'',movements:[...movements,history],days:[{date:today,openingCash:500}]})
  assert.match(manager,/Resumen de efectivo/)
  assert.match(manager,/Entradas en efectivo<\/span><strong[^>]*>\$?1,000/)
  assert.match(manager,/Gastos en efectivo<\/span><strong[^>]*>\$?200/)
  assert.match(manager,/Efectivo esperado<\/span><strong[^>]*>\$?1,300/)
  assert.match(manager,/Gasto efectivo/)
  assert.match(manager,/Entrada tarjeta/)
  assert.match(manager,/Gasto transferencia/)
  assert.match(manager,/Gasto desconocido/)
  assert.doesNotMatch(manager,/Banco|Combinado|Gasto ayer|10,000|30,000|Periodo del resumen/)
  assert.match(manager,/<input type="date"[^>]*disabled=""/)
  assert.doesNotMatch(newButton(manager,'income'),/disabled/)
  assert.doesNotMatch(newButton(manager,'expense'),/disabled/)
  const noOpening=render({role:'Gerencia',readReady:true,readError:'',movements})
  assert.match(noOpening,/Registra el fondo inicial/)
  const unavailable=render({canWrite:false})
  assert.match(newButton(unavailable,'expense'),/disabled/)
 }finally{await vite.close()}
})
