import {randomUUID} from 'node:crypto'
import {readSheets,hmsWriteClient} from './google-sheets.mjs'
import {HMS_TABLES,HMS_SYNC_TABLE,tableRange,columnName,validateHeader,buildHmsUpdates} from './hms-schema.mjs'

const lockName='HMS_RESERVATION_SYNC_MUTEX' // same name as the existing Cloudbeds lock
const schemaFields='?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'

export async function readHmsTable(req,table,endColumn){
 const [rows]=await readSheets(req,[tableRange(table,endColumn)])
 validateHeader(table,rows[0],endColumn)
 return rows
}

// A named range is a Sheets-side mutex shared by every HMS_IW writer. Unique
// IDs prevent a failed/retried invocation from deleting another writer's lock.
// A batch commits all cells and releases its lock atomically. No generic write
// endpoint is exposed: callers must supply validated business-domain patches.
export async function runHmsTransaction(client,work,{scope='operation'}={}){
 const schema=await client.call(schemaFields)
 const meta=schema.sheets?.find(s=>s.properties.title===HMS_SYNC_TABLE)?.properties
 if(!meta||meta.gridProperties?.rowCount<2||meta.gridProperties?.columnCount<1)throw Error('sheet_schema')
 const lockId='hmsWrite'+randomUUID().replaceAll('-','')
 let locked=false,committed=false
 try{
  try{
   await client.call(':batchUpdate',{requests:[{addNamedRange:{namedRange:{namedRangeId:lockId,name:lockName,range:{sheetId:meta.sheetId,startRowIndex:1,endRowIndex:2,startColumnIndex:0,endColumnIndex:1}}}}]})
   locked=true
  }catch(error){
   // A lost response may have created this invocation's lock. Only remove its unique ID.
   try{await client.call(':batchUpdate',{requests:[{deleteNamedRange:{namedRangeId:lockId}}]})}catch{}
   if(error?.message==='sheets_400'||error?.message==='sheets_409')throw Error('busy')
   throw error
  }
  const snapshots=new Map()
  const readRanges=async ranges=>{
   const result=await client.read(ranges)
   if(scope==='operation')ranges.forEach((range,i)=>snapshots.set(range,JSON.stringify(result[i])))
   return result
  }
  const readTable=async(table,endColumn)=>{
   const [rows]=await readRanges([tableRange(table,endColumn)])
   validateHeader(table,rows[0],endColumn)
   return rows
  }
  const commit=async(patches)=>{
   if(!locked||committed)throw Error('sheet_transaction_closed')
   // Grow the append-only cleaning log as needed, in the same atomic write.
   // No other table gets automatically expanded.
   const sheets=structuredClone(schema.sheets),growth=[]
   const log=sheets.find(s=>s.properties.title==='REGISTRO_LIMPIEZA')?.properties
   const required=Math.max(0,...patches.filter(p=>p.table==='REGISTRO_LIMPIEZA').map(p=>p.row))
   if(scope==='operation'&&log&&required>log.gridProperties.rowCount){
    const length=Math.max(500,required-log.gridProperties.rowCount)
    growth.push({appendDimension:{sheetId:log.sheetId,dimension:'ROWS',length}})
    log.gridProperties.rowCount+=length
   }
   const requests=[...growth,...buildHmsUpdates(sheets,patches,{scope})]
   const tables=[...new Set(patches.map(p=>p.table))].filter(t=>t!==HMS_SYNC_TABLE)
   if(tables.length){
    const headers=await client.read(tables.map(t=>{
     const def=HMS_TABLES[t],end=scope==='sync'?'Z':columnName(def.headers.length-1)
     return t+'!A'+def.headerRow+':'+end+def.headerRow
    }))
    tables.forEach((t,i)=>validateHeader(t,headers[i][0],scope==='sync'?'Z':undefined))
   }
   if(snapshots.size){
    const ranges=[...snapshots.keys()],current=await client.read(ranges)
    if(ranges.some((r,i)=>JSON.stringify(current[i])!==snapshots.get(r)))throw Object.assign(Error('Los datos cambiaron durante la operación. Actualiza e intenta de nuevo.'),{domain:true})
   }
   await client.call(':batchUpdate',{requests:[...requests,{deleteNamedRange:{namedRangeId:lockId}}]})
   committed=true;locked=false
  }
  return await work({readTable,readRanges,commit})
 }finally{
  if(locked)try{await client.call(':batchUpdate',{requests:[{deleteNamedRange:{namedRangeId:lockId}}]})}catch{console.error('HMS write lock release requires review',lockId)}
 }
}

export async function withHmsWrite(req,work,options){
 return runHmsTransaction(await hmsWriteClient(req),work,options)
}
