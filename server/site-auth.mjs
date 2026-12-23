import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
const digest=s=>createHash('sha256').update(s).digest()
const validPassword=value=>typeof value==='string'&&value.length>=4
const owner=Object.freeze({id:'USR-OWNER',name:'Cuenta principal',role:'Dueño'})
const manager=Object.freeze({id:'USR-MANAGER',name:'Cuenta de gerencia',role:'Gerencia'})
const managerConfigured=()=>validPassword(process.env.HMS_MANAGER_PASSWORD)
export const configured=()=>validPassword(process.env.HMS_SITE_PASSWORD)&&typeof process.env.HMS_SESSION_SECRET==='string'&&process.env.HMS_SESSION_SECRET.length>=32
const matches=(value,secret)=>validPassword(secret)&&timingSafeEqual(digest(value),digest(secret))
export function principalForPassword(value){
 if(!configured()||typeof value!=='string'||!/^\d+$/.test(value))return null
 if(matches(value,process.env.HMS_SITE_PASSWORD))return owner
 if(matches(value,process.env.HMS_MANAGER_PASSWORD))return manager
 return null
}
export const checkPassword=value=>principalForPassword(value)!==null
const sign=body=>createHmac('sha256',process.env.HMS_SESSION_SECRET).update(body).digest('base64url')
const cookieName='__Host-hms_session'
const lifetime=8*60*60
export function sessionCookie(now=Date.now(),principal=owner){
 if(!configured())throw Error('session_not_configured')
 const body=Math.floor(now/1000+lifetime)+'.'+randomBytes(24).toString('base64url')+'.'+principal.id
 return cookieName+'='+body+'.'+sign(body)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+lifetime
}
export const clearCookie=()=>cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'
export function sessionPrincipal(req,now=Date.now()){
 if(!configured())return null
 const cookie=String(req.headers?.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))
 if(!cookie)return null
 const [expires,nonce,id,sig,...extra]=cookie.slice(cookieName.length+1).split('.')
 if(extra.length||!/^\d{10}$/.test(expires??'')||!nonce||!sig||Number(expires)<=now/1000)return null
 if(!timingSafeEqual(digest(sig),digest(sign(expires+'.'+nonce+'.'+id))))return null
 return id===owner.id?owner:id===manager.id&&managerConfigured()?manager:null
}
export const hasSession=(req,now=Date.now())=>sessionPrincipal(req,now)!==null
export const canViewCashflow=principal=>principal?.id===owner.id
export function sameOriginMutation(req){
 const origin=req.headers?.origin,host=req.headers?.host,site=req.headers?.['sec-fetch-site']
 if(typeof origin!=='string'||typeof host!=='string'||(site&&site!=='same-origin'))return false
 try{
  const url=new URL(origin)
  return url.origin===origin&&url.host===host&&
    (url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
 }catch{return false}
}
