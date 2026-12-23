import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
test('summary hides Cashflow for manager while retaining the revenue card',async()=>{
 const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
 try{
  const {SummaryView}=await vite.ssrLoadModule('/src/components/DashboardViews.tsx')
  const {emptyDashboard}=await vite.ssrLoadModule('/src/data/emptyData.ts')
  const data=emptyDashboard()
  data.monthly=[{key:'2026-12',year:2026,month:12,revenue:20000,costs:1000,roomNights:10,availableNights:100,costsAvailable:true}]
  const render=role=>renderToStaticMarkup(React.createElement(SummaryView,{data,role,onOpenRms:()=>{},onOpenCashflow:()=>{}}))
  assert.match(render('Dueño'),/Ver Cashflow/)
  const manager=render('Gerencia')
  assert.doesNotMatch(manager,/Ver Cashflow/)
  assert.match(manager,/Ingresos/)
 }finally{await vite.close()}
})
