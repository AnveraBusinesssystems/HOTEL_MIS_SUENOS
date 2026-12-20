import test from 'node:test'
import assert from 'node:assert/strict'
import {makeSummary} from '../server/summary-data.mjs'
import handler from '../api/summary.js'
const mh=['Mes','Noches-habitación disponibles','Noches-habitación ocupadas','Ocupación','Ingreso de habitaciones','ADR','RevPAR','Reservas activas','Reservas canceladas']
const dh=['Fecha','Día','Habitaciones disponibles','Habitaciones ocupadas','Ocupación'];dh[13]='Ingreso estimado de habitaciones'
const serial=s=>(Date.parse(s)-Date.UTC(1899,11,30))/86400000
const row=(date,n)=>{const r=[serial(date),'',17,n,n/17];r[13]=n*1000;return r}
const now=new Date('2026-12-13T03:00:00Z')
test('maps sheet rows in Cancun time',()=>{const p=makeSummary([mh,[serial('2026-12-01'),527,115,0,183367.55,0,0,40,2]],[dh,row('2026-12-13',4),row('2026-12-12',5)],now);assert.equal(p.monthly[0].revenue,183367.55);assert.equal(p.performance.length,31);assert.equal(p.performance[0].date,'2026-12-01');assert.equal(p.performance[30].date,'2026-12-31');assert.equal(p.rateDays[0].available,12);assert.equal(p.monthly[0].costsAvailable,false)})
test('rejects wrong headers and missing revenue',()=>{assert.throws(()=>makeSummary([['bad']],[dh],now));assert.throws(()=>makeSummary([mh,[serial('2026-12-01'),527,115,0,'',0,0,40,2]],[dh],now))})
test('endpoint rejects requests without a session and refuses writes',async()=>{let status;const res={setHeader(){},status(n){status=n;return this},json(){}};await handler({method:'GET',headers:{}},res);assert.equal(status,401);await handler({method:'POST',headers:{}},res);assert.equal(status,405)})
