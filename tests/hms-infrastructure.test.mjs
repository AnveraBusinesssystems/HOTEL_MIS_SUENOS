import test from 'node:test'
import assert from 'node:assert/strict'
import {HMS_TABLES,tableRange,validateHeader,buildHmsUpdates,columnName} from '../server/hms-schema.mjs'
import {runHmsTransaction} from '../server/hms-data.mjs'
import {sessionPrincipal,sessionCookie,sameOriginMutation} from '../server/site-auth.mjs'
import {hmsWriteClient} from '../server/google-sheets.mjs'
import sessionHandler from '../api/session.js'
import syncHandler from '../api/reservation-sync.js'

const metadata=Object.entries(HMS_TABLES).map(([title,def],i)=>({properties:{title,sheetId:i+1,gridProperties:{rowCount:1000,columnCount:def.headers.length}}}))
metadata.push({properties:{title:'HMS_SYNC_STATE',sheetId:99,gridProperties:{rowCount:10,columnCount:2}}})

test('HMS table ranges and headers are checked, including blank reservation key header',()=>{
 assert.equal(tableRange('RESERVAS'),'RESERVAS!A1:AI')
 assert.equal(tableRange('CIERRES_CAJA'),'CIERRES_CAJA!A5:T')
 assert.equal(tableRange('RESERVAS','Z'),'RESERVAS!A1:Z')
 assert.doesNotThrow(()=>validateHeader('RESERVAS',HMS_TABLES.RESERVAS.headers.slice(0,26),'Z'))
 assert.throws(()=>validateHeader('RESERVAS',['bad'],'Z'),/sheet_schema/)
 assert.throws(()=>tableRange('unknown'),/sheet_table/)
})
test('sparse patches update only authorized cells, preserve formula gaps and use literal values',()=>{
 const req=buildHmsUpdates(metadata,[{table:'CIERRES_CAJA',row:6,values:{C:1000,G:500,T:'=literal'}}])
 assert.deepEqual(req.map(r=>r.updateCells.start.columnIndex),[2,6,19])
 assert.equal(req[2].updateCells.rows[0].values[0].userEnteredValue.stringValue,'=literal')
 assert.ok(req.every(r=>r.updateCells.fields==='userEnteredValue'))
 for(const [table,col] of [['RESERVAS','AA'],['RESERVAS','U'],['TOURS','J'],['CIERRES_CAJA','H'],['TURNOS_PERSONAL','K'],['SOLICITUDES_PERSONAL','D'],['ESTADO_HABITACIONES','F'],['INDICADORES','A']]){
  assert.throws(()=>buildHmsUpdates(metadata,[{table,row:8,values:{[col]:1}}]),/sheet_protected_column/)
 }
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'RESERVAS',row:1,values:{V:1}}]),/sheet_capacity/)
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'RESERVAS',row:1001,values:{V:1}}]),/sheet_capacity/)
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'RESERVAS',row:2,values:{V:NaN}}]),/sheet_value/)
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'RESERVAS',row:2,values:{V:1}},{table:'RESERVAS',row:2,values:{V:2}}]),/sheet_duplicate_cell/)
})
test('sync can patch A:Z and its metadata but cannot change formula columns or unrelated tables',()=>{
 const values=Object.fromEntries(Array.from({length:26},(_,i)=>[columnName(i),i]))
 const result=buildHmsUpdates(metadata,[{table:'RESERVAS',row:2,values},{table:'HMS_SYNC_STATE',row:1,values:{A:'timestamp',B:'stats'}}],{scope:'sync'})
 assert.equal(result.length,2);assert.equal(result[0].updateCells.rows[0].values.length,26)
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'RESERVAS',row:2,values:{AA:'bad'}}],{scope:'sync'}),/sheet_protected_column/)
 assert.throws(()=>buildHmsUpdates(metadata,[{table:'PERSONAL',row:6,values:{A:'bad'}}],{scope:'sync'}),/sheet_table/)
})
function fakeClient({busy=false,badHeader=false}={}){
 const batches=[];let lock=null
 return {batches,get lock(){return lock},async call(path,body){
  if(!body)return {sheets:metadata}
  batches.push(body.requests)
  for(const r of body.requests){
   if(r.addNamedRange){if(busy||lock)throw Error('sheets_400');lock=r.addNamedRange.namedRange.namedRangeId}
   if(r.deleteNamedRange){if(r.deleteNamedRange.namedRangeId!==lock)throw Error('sheets_400');lock=null}
  }
  return {}
 },async read(ranges){return ranges.map(r=>[badHeader?['bad']:HMS_TABLES[r.split('!')[0]].headers])}}
}
test('one transaction atomically writes and releases its own lock',async()=>{
 const c=fakeClient()
 await runHmsTransaction(c,async tx=>{
  await tx.readTable('RESERVAS','Z')
  await tx.commit([{table:'RESERVAS',row:2,values:{V:10,W:0}},{table:'MOVIMIENTOS_CAJA',row:6,values:{A:'id',I:10}}])
 })
 assert.equal(c.lock,null);assert.equal(c.batches.length,2)
 assert.equal(c.batches[1].filter(r=>r.updateCells).length,3)
 assert.equal(c.batches[1].at(-1).deleteNamedRange.namedRangeId,c.batches[0][0].addNamedRange.namedRange.namedRangeId)
})
test('errors or header changes release the lock without writing cells',async()=>{
 const c=fakeClient({badHeader:true})
 await assert.rejects(runHmsTransaction(c,tx=>tx.commit([{table:'RESERVAS',row:2,values:{V:10}}])),/sheet_schema/)
 assert.equal(c.lock,null);assert.equal(c.batches.flat().some(r=>r.updateCells),false)
 const b=fakeClient({busy:true})
 await assert.rejects(runHmsTransaction(b,()=>{throw Error('should not execute')}),/busy/)
 assert.equal(b.batches.flat().some(r=>r.updateCells),false)
})
function response(){return {statusCode:0,payload:null,setHeader(){},status(n){this.statusCode=n;return this},json(value){this.payload=value;return this}}}
test('owner identity is server-verified and write access rejects anonymous/cross-origin requests',async()=>{
 const old=process.env.HMS_SITE_PASSWORD;process.env.HMS_SITE_PASSWORD='test-only-password'
 process.env.HMS_SESSION_SECRET='test-only-session-secret-not-production'
 try{
  const cookie=sessionCookie().split(';')[0],headers={cookie,host:'hotel.example',origin:'https://hotel.example','sec-fetch-site':'same-origin'}
  assert.equal(sessionPrincipal({headers}).role,'Dueño')
  assert.equal(sessionPrincipal({headers:{}}),null)
  assert.equal(sameOriginMutation({headers}),true)
  assert.equal(sameOriginMutation({headers:{...headers,origin:'https://other.example'}}),false)
  assert.equal(sameOriginMutation({headers:{...headers,origin:'invalid'}}),false)
  await assert.rejects(hmsWriteClient({headers:{}}),/auth_required/)
  await assert.rejects(hmsWriteClient({headers:{...headers,origin:'https://other.example'}}),/auth_required/)
  let res=response();sessionHandler({method:'GET',headers},res);assert.equal(res.statusCode,200);assert.equal(res.payload.data.id,'USR-OWNER')
  res=response();sessionHandler({method:'GET',headers:{}},res);assert.equal(res.statusCode,401)
  res=response();sessionHandler({method:'POST',headers:{...headers,origin:'https://other.example'},body:{password:'test-only-password'}},res);assert.equal(res.statusCode,403)
  res=response();await syncHandler({method:'POST',headers:{...headers,origin:'invalid'}},res);assert.equal(res.statusCode,403)
 }finally{if(old===undefined)delete process.env.HMS_SITE_PASSWORD;else process.env.HMS_SITE_PASSWORD=old}
})
test('shared Sheets client keeps read-only scopes and serial values',async()=>{
 const {readSheets}=await import('../server/google-sheets.mjs')
 const keys=['GCP_PROJECT_NUMBER','GCP_WORKLOAD_IDENTITY_POOL_ID','GCP_WORKLOAD_IDENTITY_PROVIDER_ID','GCP_SERVICE_ACCOUNT_EMAIL','GOOGLE_SPREADSHEET_ID']
 const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]))
 const original=globalThis.fetch
 const calls=[]
 try{
  keys.forEach((k,i)=>{process.env[k]='test'+i})
  globalThis.fetch=async(url,options)=>{
   calls.push({url:String(url),options})
   if(calls.length===1)return {ok:true,json:async()=>({access_token:'mock-sts'})}
   if(calls.length===2)return {ok:true,json:async()=>({accessToken:'mock-iam'})}
   return {ok:true,json:async()=>({valueRanges:[{values:[['Mes'],[46353]]}]})}
  }
  const data=await readSheets({headers:{'x-vercel-oidc-token':'mock-oidc'}},['INDICADORES!A6:A7'])
  assert.deepEqual(data,[[['Mes'],[46353]]])
  assert.deepEqual(JSON.parse(calls[1].options.body).scope,['https://www.googleapis.com/auth/spreadsheets.readonly'])
  const readURL=new URL(calls[2].url)
  assert.equal(readURL.searchParams.get('valueRenderOption'),'UNFORMATTED_VALUE')
  assert.equal(readURL.searchParams.get('dateTimeRenderOption'),'SERIAL_NUMBER')
  assert.equal(calls[2].options.method,'GET')
 }finally{globalThis.fetch=original;for(const k of keys){if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k]}}
})
test('existing private reporting APIs still reject unauthorized requests',async()=>{
 for(const name of ['summary','indicators','rms','reservations','cashflow','reservation-sync']){
  const {default:handler}=await import('../api/'+name+'.js')
  const res=response();await handler({method:'GET',headers:{},query:{}},res)
  assert.equal(res.statusCode,401,name)
 }
})
test('append-only cleaning log grows atomically without resizing other tables',async()=>{
 const c=fakeClient()
 await runHmsTransaction(c,tx=>tx.commit([{table:'REGISTRO_LIMPIEZA',row:1001,values:{A:46378,B:'CHA-1',C:'Marcar sucia'}}]))
 assert.equal(c.batches[1][0].appendDimension.dimension,'ROWS')
 assert.equal(c.batches[1][0].appendDimension.length,500)
 assert.equal(c.batches[1][1].updateCells.start.rowIndex,1000)
 assert.equal(c.lock,null)
})
