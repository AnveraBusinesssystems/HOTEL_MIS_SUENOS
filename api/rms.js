import {HMS_CONFIG_RANGES} from '../server/hms-schema.mjs'
import {hasSession} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {makeRms} from '../server/rms-data.mjs'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
 if(!hasSession(req))return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
 try{
  const ranges=[HMS_CONFIG_RANGES.rooms,'RESERVAS!G1:L','RESERVAS!Q1:Q','RESERVAS!AC1:AD']
  const data=makeRms(...await readSheets(req,ranges))
  try {
   const [base,recommended]=await readSheets(req,['TARIFAS_BASE_180D!A:M','RMS_RECOMMENDED_180D!A:S'],'1JV17faF2KpSdw15TSqhf3QWpPvy3Cpism--QwTNdqdQ')
   if(base[0]?.[0]!=='target_date'||base[0]?.[1]!=='category_code'||base[0]?.[4]!=='baseline_rate_mxn'||recommended[0]?.[1]!=='target_date'||recommended[0]?.[2]!=='category_code'||recommended[0]?.[5]!=='recommended_price')throw Error('pricing_schema')
   const rates=new Map(base.slice(1).filter(r=>typeof r[4]==='number'&&r[4]>0).map(r=>[r[0]+'-'+r[1],r[4]]))
   const rec=new Map(recommended.slice(1).filter(r=>typeof r[5]==='number'&&r[5]>0).map(r=>[r[1]+'-'+r[2],r]))
   data.calendar=data.calendar.map(row=>({...row,baseRate:rates.get(row.id)??null,recommendedRate:rec.get(row.id)?.[5]??null,reason:rec.has(row.id)?'Recomendación simulada del modelo RMS, no publicada en Cloudbeds. Ejecución: '+rec.get(row.id)[0]:null}))
  }catch{data.pricingError='No se pudieron consultar las tarifas del modelo RMS.'}
  return res.status(200).json({ok:true,data})
 }catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar RMS en Google Sheets.'}})}
}
