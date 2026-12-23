import {sessionPrincipal,sameOriginMutation} from './site-auth.mjs'
import {withHmsWrite} from './hms-data.mjs'
export function operationalHandler({read,write,actions,authorize}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,error:{message:'Método no permitido.'}})}
  const principal=sessionPrincipal(req)
  if(!principal)return res.status(401).json({ok:false,error:{message:'Sesión no válida. Vuelve a iniciar sesión.'}})
  if(authorize&&!authorize(principal))return res.status(403).json({ok:false,error:{message:'Acceso no autorizado.'}})
  if(req.method==='POST'&&!sameOriginMutation(req))return res.status(403).json({ok:false,error:{message:'Origen no autorizado.'}})
  const body=req.body
  if(req.method==='POST'&&(!body||typeof body!=='object'||Array.isArray(body)||!actions.includes(body.action)))return res.status(400).json({ok:false,error:{message:'Acción no permitida.'}})
  try{
   const data=req.method==='GET'?await read(req,principal):await withHmsWrite(req,tx=>write(tx,body,principal))
   return res.status(200).json({ok:true,data})
  }catch(e){
   if(e?.domain)return res.status(409).json({ok:false,error:{message:e.message}})
   if(e?.message==='busy')return res.status(409).json({ok:false,error:{message:'Hay otra actualización en curso. Intenta de nuevo.'}})
   console.error('HMS operational request failed',e?.message)
   return res.status(502).json({ok:false,error:{message:'No se pudo confirmar la operación en HMS_IW. Revisa la conexión antes de repetir.'}})
  }
 }
}
