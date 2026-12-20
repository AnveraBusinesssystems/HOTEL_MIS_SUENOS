import {tableRange} from '../server/hms-schema.mjs'
import { hasSession } from '../server/site-auth.mjs'
import { readSheets } from '../server/google-sheets.mjs'
import { makeSummary } from '../server/summary-data.mjs'
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
  if(!hasSession(req))return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
  try{const [months,days,reservations]=await readSheets(req,[tableRange('INDICADORES'),tableRange('OPERACION_DIARIA'),'RESERVAS!G1:AA']);return res.status(200).json({ok:true,data:makeSummary(months,days,new Date(),reservations)})}
  catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar Google Sheets.'}})}
}
