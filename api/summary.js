import { timingSafeEqual,createHash } from 'node:crypto'
import { readSheets } from '../server/google-sheets.mjs'
import { makeSummary } from '../server/summary-data.mjs'
const digest=s=>createHash('sha256').update(s).digest()
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
  const key=process.env.HMS_SUMMARY_ACCESS_KEY
  if(!key||key.length<20)return res.status(503).json({ok:false,error:{message:'Configura HMS_SUMMARY_ACCESS_KEY en Vercel (mínimo 20 caracteres).'}})
  const supplied=req.headers.authorization
  if(typeof supplied!=='string'||!supplied.startsWith('Bearer ')||!timingSafeEqual(digest(supplied.slice(7)),digest(key)))return res.status(401).json({ok:false,error:{message:'Ingresa la clave de acceso a Resumen.'}})
  try{return res.status(200).json({ok:true,data:makeSummary(...await readSheets(req,['INDICADORES!A6:O','OPERACION_DIARIA!A6:R']))})}
  catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar Google Sheets.'}})}
}
