import test from 'node:test'
import assert from 'node:assert/strict'
import {checkPassword,sessionCookie,hasSession,sessionPrincipal} from '../server/site-auth.mjs'
import sessionHandler from '../api/session.js'
import cashflowHandler from '../api/cashflow.js'
import forecastHandler from '../api/cashflow-forecast.js'
const fixture={HMS_SITE_PASSWORD:'0123',HMS_MANAGER_PASSWORD:'4567',HMS_SESSION_SECRET:'test-only-session-secret-not-production'}
async function withAuth(run){
 const backup=Object.fromEntries(Object.keys(fixture).map(k=>[k,process.env[k]]))
 Object.assign(process.env,fixture)
 try{await run()}finally{for(const [key,value] of Object.entries(backup)){if(value===undefined)delete process.env[key];else process.env[key]=value}}
}
const response=()=>({statusCode:0,headers:{},payload:null,setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(value){this.payload=value;return this}})
const origin={host:'hotel.example',origin:'https://hotel.example','sec-fetch-site':'same-origin'}
test('site login verifies credentials, signs identity and rejects expired or modified sessions',()=>withAuth(()=>{
 assert.equal(checkPassword('wrong'),false)
 assert.equal(checkPassword('0123'),true)
 assert.equal(checkPassword(123),false)
 assert.equal(checkPassword('01a23'),false)
 assert.equal(checkPassword('0123 '),false)
 const now=Date.now(),cookie=sessionCookie(now).split(';')[0]
 assert.equal(hasSession({headers:{cookie}},now),true)
 assert.equal(hasSession({headers:{cookie:cookie+'x'}},now),false)
 assert.equal(hasSession({headers:{cookie}},now+9*3600000),false)
 process.env.HMS_SITE_PASSWORD='123'
 assert.equal(checkPassword('123'),false)
}))
test('manager PIN establishes separate identity and cannot read or write either Cashflow endpoint',()=>withAuth(async()=>{
 for(const [password,role,id] of [['0123','Dueño','USR-OWNER'],['4567','Gerencia','USR-MANAGER']]){
  let r=response()
  sessionHandler({method:'POST',headers:origin,body:{password,role:'Dueño'}},r)
  assert.equal(r.statusCode,200)
  assert.equal(r.payload.data.id,id)
  const cookie=r.headers['Set-Cookie'].split(';')[0],headers={...origin,cookie}
  r=response();sessionHandler({method:'GET',headers},r)
  assert.equal(r.payload.data.role,role)
  if(role==='Gerencia'){
   assert.equal(sessionPrincipal({headers:{cookie:cookie.replace('USR-MANAGER','USR-OWNER')}}),null)
   r=response();await cashflowHandler({method:'GET',headers,query:{period:'2026-12'}},r);assert.equal(r.statusCode,403)
   r=response();await forecastHandler({method:'GET',headers},r);assert.equal(r.statusCode,403)
   for(const action of ['cashflow.forecast.create','cashflow.forecast.update','cashflow.forecast.remove']){
    r=response();await forecastHandler({method:'POST',headers,body:{action}},r);assert.equal(r.statusCode,403)
   }
  }else{
   r=response();await cashflowHandler({method:'GET',headers,query:{period:'invalid'}},r);assert.equal(r.statusCode,400) // permission passed, no Sheet read
  }
 }
 const r=response();sessionHandler({method:'POST',headers:origin,body:{password:'wrong'}},r);assert.equal(r.statusCode,401)
}))
