import {hasSession} from '../server/site-auth.mjs'
import {readSheets} from '../server/google-sheets.mjs'
import {makeReservations} from '../server/reservations-data.mjs'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:{message:'Método no permitido'}})}
 if(!hasSession(req))return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
 try{
  const [rows]=await readSheets(req,['RESERVAS!A1:AI'])
  return res.status(200).json({ok:true,data:makeReservations(rows)})
 }catch{return res.status(502).json({ok:false,error:{message:'No se pudo leer o validar RESERVAS en Google Sheets.'}})}
}
