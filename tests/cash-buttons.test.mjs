import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
const noop=()=>{}
test('Caja renders entry and expense buttons enabled without an initial read, but protects closed days and existing records',async()=>{
 const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
 try{
  const {CashView}=await vite.ssrLoadModule('/src/components/CashView.tsx')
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
  const unavailable=render({canWrite:false})
  assert.match(newButton(unavailable,'expense'),/disabled/)
 }finally{await vite.close()}
})
