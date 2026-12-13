// Shared, server-only OIDC client. No permanent Google key.
export async function readSheets(req,ranges,spreadsheetId=process.env.GOOGLE_SPREADSHEET_ID) {
  const {GCP_PROJECT_NUMBER:n,GCP_WORKLOAD_IDENTITY_POOL_ID:p,GCP_WORKLOAD_IDENTITY_PROVIDER_ID:i,GCP_SERVICE_ACCOUNT_EMAIL:e}=process.env
  const id=spreadsheetId
  if(!n||!p||!i||!e||!id||!/^[A-Za-z0-9_-]+$/.test(id.trim())) throw Error('configuration')
  const token=req.headers['x-vercel-oidc-token']||process.env.VERCEL_OIDC_TOKEN
  if(typeof token!=='string'||!token) throw Error('vercel_oidc')
  const sts=await fetch('https://sts.googleapis.com/v1/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',audience:'//iam.googleapis.com/projects/'+n+'/locations/global/workloadIdentityPools/'+p+'/providers/'+i,scope:'https://www.googleapis.com/auth/cloud-platform',requested_token_type:'urn:ietf:params:oauth:token-type:access_token',subject_token_type:'urn:ietf:params:oauth:token-type:jwt',subject_token:token}),signal:AbortSignal.timeout(10000)})
  if(!sts.ok) throw Error('google_sts')
  const federated=(await sts.json()).access_token
  if(!federated) throw Error('google_sts')
  const iam=await fetch('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+encodeURIComponent(e)+':generateAccessToken',{method:'POST',headers:{Authorization:'Bearer '+federated,'Content-Type':'application/json'},body:JSON.stringify({scope:['https://www.googleapis.com/auth/spreadsheets.readonly'],lifetime:'600s'}),signal:AbortSignal.timeout(10000)})
  if(!iam.ok) throw Error('service_account')
  const access=(await iam.json()).accessToken
  if(!access) throw Error('service_account')
  const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id.trim())+'/values:batchGet')
  for(const range of ranges) url.searchParams.append('ranges',range)
  url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE')
  url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER')
  const response=await fetch(url,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000)})
  if(!response.ok) throw Error('sheets_read')
  const data=await response.json()
  if(data.valueRanges?.length!==ranges.length) throw Error('sheet_schema')
  return data.valueRanges.map(x=>x.values??[])
}
