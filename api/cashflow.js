import {tableRange} from '../server/hms-schema.mjs'
import {sessionPrincipal,canViewCashflow} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {makeCashflow} from '../server/cashflow-data.mjs'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
 const principal=sessionPrincipal(req)
 if(!principal)return res.status(401).json({ok:false,error:{message:'Sesión no válida.'}})
 if(!canViewCashflow(principal))return res.status(403).json({ok:false,error:{message:'Acceso no autorizado a Cashflow.'}})
 const period=typeof req.query?.period==='string'?req.query.period:''
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))return res.status(400).json({ok:false,error:{message:'Periodo inválido'}})
 try{
  const [rows,months]=await readSheets(req,['RESERVAS!G1:AB',tableRange('INDICADORES','E')])
  const match=months.slice(1).find(r=>typeof r[0]==='number'&&new Date(Date.UTC(1899,11,30)+Math.floor(r[0])*86400000).toISOString().slice(0,7)===period)
  return res.status(200).json({ok:true,data:makeCashflow(rows,period,typeof match?.[4]==='number'?match[4]:null)})
 }catch{return res.status(502).json({ok:false,error:{message:'No se pudo calcular Cashflow desde Google Sheets.'}})}
}
