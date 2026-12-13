import {hasSession} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {makeRms} from '../server/rms-data.mjs'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
 if(!hasSession(req))return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
 try{
  const ranges=['CONFIGURACION!A18:E','RESERVAS!G1:L','RESERVAS!Q1:Q','RESERVAS!AC1:AD']
  return res.status(200).json({ok:true,data:makeRms(...await readSheets(req,ranges))})
 }catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar RMS en Google Sheets.'}})}
}
