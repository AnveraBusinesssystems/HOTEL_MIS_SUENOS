import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
const digest=s=>createHash('sha256').update(s).digest()
export const configured=()=>typeof process.env.HMS_SITE_PASSWORD==='string'&&process.env.HMS_SITE_PASSWORD.length>=16
export const checkPassword=value=>configured()&&typeof value==='string'&&timingSafeEqual(digest(value),digest(process.env.HMS_SITE_PASSWORD))
const sign=body=>createHmac('sha256',process.env.HMS_SITE_PASSWORD).update(body).digest('base64url')
const cookieName='__Host-hms_session'
const lifetime=8*60*60
export function sessionCookie(now=Date.now()){
 const body=Math.floor(now/1000+lifetime)+'.'+randomBytes(24).toString('base64url')
 return cookieName+'='+body+'.'+sign(body)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+lifetime
}
export const clearCookie=()=>cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'
export function hasSession(req,now=Date.now()){
 if(!configured())return false
 const cookie=String(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))
 if(!cookie)return false
 const [expires,nonce,sig,...extra]=cookie.slice(cookieName.length+1).split('.')
 if(extra.length||!/^\d{10}$/.test(expires??'')||!nonce||!sig||Number(expires)<=now/1000)return false
 return timingSafeEqual(digest(sig),digest(sign(expires+'.'+nonce)))
}
