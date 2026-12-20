import {tableRange} from '../server/hms-schema.mjs'
import {hasSession} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {readRoomIndicators} from '../server/indicators-data.mjs'
import {makeSummary} from '../server/summary-data.mjs'
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
  if(!hasSession(req))return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
  try{
    const includeMonthly=req.query?.includeMonthly==='true'
    const ranges=[tableRange('INDICADORES_HABITACIONES','L')]
    if(includeMonthly)ranges.push(tableRange('INDICADORES'),tableRange('OPERACION_DIARIA'))
    const [rooms,monthly,daily]=await readSheets(req,ranges)
    const result=readRoomIndicators(rooms)
    if(includeMonthly)result.monthly=makeSummary(monthly,daily).monthly
    return res.status(200).json({ok:true,data:result})
  }catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar Indicadores en Google Sheets.'}})}
}
