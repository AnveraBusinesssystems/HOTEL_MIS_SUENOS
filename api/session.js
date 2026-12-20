import {configured,checkPassword,sessionCookie,clearCookie,sessionPrincipal,sameOriginMutation} from '../server/site-auth.mjs'
export default function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(req.method==='GET'){const principal=sessionPrincipal(req);return res.status(principal?200:401).json(principal?{ok:true,data:principal}:{ok:false,error:'Sesión no válida.'})}
 if(['POST','DELETE'].includes(req.method)&&!sameOriginMutation(req))return res.status(403).json({ok:false,error:'Origen no permitido.'})
 if(req.method==='DELETE'){res.setHeader('Set-Cookie',clearCookie());return res.status(200).json({ok:true})}
 if(req.method!=='POST')return res.status(405).json({ok:false,error:'Método no permitido'})
 if(!configured())return res.status(503).json({ok:false,error:'Configura HMS_SITE_PASSWORD en Vercel (mínimo 4 caracteres).'})
 let body=req.body
 if(typeof body==='string'){try{body=JSON.parse(body)}catch{return res.status(400).json({ok:false,error:'Solicitud inválida'})}}
 if(!checkPassword(body?.password))return res.status(401).json({ok:false,error:'Contraseña incorrecta'})
 res.setHeader('Set-Cookie',sessionCookie())
 return res.status(200).json({ok:true})
}
