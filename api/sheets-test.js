// Read-only connectivity diagnostic. Never returns spreadsheet contents or credentials.
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET') return res.status(405).json({ok:false,stage:'method'})
  let stage='configuration'
  try {
    const {GCP_PROJECT_NUMBER:n,GCP_WORKLOAD_IDENTITY_POOL_ID:p,GCP_WORKLOAD_IDENTITY_PROVIDER_ID:i,GCP_SERVICE_ACCOUNT_EMAIL:e,GOOGLE_SPREADSHEET_ID:id}=process.env
    if(!n||!p||!i||!e||!id) throw Error()
    if(!/^[A-Za-z0-9_-]+$/.test(id.trim())) return res.status(503).json({ok:false,stage,reason:'INVALID_SPREADSHEET_ID_FORMAT'})
    stage='vercel_oidc'
    const token=req.headers['x-vercel-oidc-token']||process.env.VERCEL_OIDC_TOKEN
    if(typeof token!=='string'||!token) throw Error()
    stage='google_sts'
    const sts=await fetch('https://sts.googleapis.com/v1/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',audience:'//iam.googleapis.com/projects/'+n+'/locations/global/workloadIdentityPools/'+p+'/providers/'+i,scope:'https://www.googleapis.com/auth/cloud-platform',requested_token_type:'urn:ietf:params:oauth:token-type:access_token',subject_token_type:'urn:ietf:params:oauth:token-type:jwt',subject_token:token}),signal:AbortSignal.timeout(10000)})
    if(!sts.ok) throw Error()
    const federated=(await sts.json()).access_token
    if(!federated) throw Error()
    stage='service_account'
    const iam=await fetch('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+encodeURIComponent(e)+':generateAccessToken',{method:'POST',headers:{Authorization:'Bearer '+federated,'Content-Type':'application/json'},body:JSON.stringify({scope:['https://www.googleapis.com/auth/spreadsheets.readonly'],lifetime:'600s'}),signal:AbortSignal.timeout(10000)})
    if(!iam.ok) throw Error()
    const access=(await iam.json()).accessToken
    if(!access) throw Error()
    stage='sheets_read'
    const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id.trim())+'/values:batchGet')
    for(const range of ['INDICADORES!A6:E7','OPERACION_DIARIA!A6:E7']) url.searchParams.append('ranges',range)
    const response=await fetch(url,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000)})
    if(!response.ok) {
      const body=await response.json().catch(()=>({}))
      const reasons=[...(body.error?.details??[]).map(x=>x.reason),...(body.error?.errors??[]).map(x=>x.reason)]
      const reason=reasons.find(x=>typeof x==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,80}$/.test(x))
      const status=body.error?.status
      return res.status(503).json({ok:false,stage,httpStatus:response.status,googleStatus:typeof status==='string'&&/^[A-Z_]{1,80}$/.test(status)?status:undefined,reason})
    }
    stage='sheet_schema'
    const data=await response.json()
    if(data.valueRanges?.[0]?.values?.[0]?.[0]!=='Mes'||data.valueRanges?.[1]?.values?.[0]?.[0]!=='Fecha') throw Error()
    if(!data.valueRanges.every(r=>r.values?.length>=2)) throw Error()
    return res.status(200).json({ok:true,stage:'connected'})
  } catch { return res.status(503).json({ok:false,stage}) }
}
