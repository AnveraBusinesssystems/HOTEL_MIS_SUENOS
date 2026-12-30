import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,RefreshCw} from 'lucide-react'
import {CartesianGrid,Line,LineChart,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {apiClient} from '../services/apiClient'
import {calculateForecast,type Expense,type ForecastSnapshot,type Horizon,type PlannedExpense} from '../services/cashflowForecast'

const mx=(v:number)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:2}).format(v)
const dateLabel=(s:string)=>new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'))
const shortDate=(s:string)=>s.slice(8,10)+'/'+s.slice(5,7)
const errText=(e:unknown)=>e instanceof Error?e.message:'No se pudo completar la solicitud.'
const blank=(date='')=>({date,amount:'',concept:''})
type Draft=ReturnType<typeof blank>
type Props={onBack:()=>void;onActual:()=>void}

export function CashflowForecastView({onBack,onActual}:Props){
 const [snapshot,setSnapshot]=useState<ForecastSnapshot|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [horizon,setHorizon]=useState<Horizon>(30)
 const [draft,setDraft]=useState<Draft>(blank())
 const [editing,setEditing]=useState<PlannedExpense|null>(null)
 const [removing,setRemoving]=useState<number|null>(null)
 const [saving,setSaving]=useState(false)
 const [balance,setBalance]=useState('')
 const active=useRef(true)
 const busy=useRef(false)
 const controller=useRef<AbortController|null>(null)

 async function load(){
  controller.current?.abort()
  const c=new AbortController()
  controller.current=c
  setLoading(true);setError('')
  // Never keep showing previous estimates as current if a reload fails.
  try{
   const data=await apiClient.get<ForecastSnapshot>('/api/cashflow-forecast',undefined,c.signal)
   if(c.signal.aborted||!active.current)return
   setSnapshot(data);setDraft(d=>d.date?d:{...d,date:data.today})
  }catch(e){
   if(!c.signal.aborted&&active.current){setSnapshot(null);setError(errText(e))}
  }finally{if(!c.signal.aborted&&active.current)setLoading(false)}
 }
 useEffect(()=>{
  active.current=true
  void load()
  return ()=>{active.current=false;controller.current?.abort()}
 },[])
 const numericBalance=balance.trim()===''?null:Number(balance)
 const validBalance=numericBalance===null||Number.isFinite(numericBalance)&&Math.abs(numericBalance)<=1e10&&Math.abs(numericBalance*100-Math.round(numericBalance*100))<.0001
 const result=snapshot?calculateForecast(snapshot,horizon,validBalance?numericBalance:null):null
 const canSubmit=Boolean(snapshot&&draft.date&&draft.concept.trim()&&draft.amount.trim()&&Number.isFinite(Number(draft.amount))&&Number(draft.amount)>0&&Number(draft.amount)<=1e10&&Math.abs(Number(draft.amount)*100-Math.round(Number(draft.amount)*100))<.0001)

 async function mutate(action:string,payload:Record<string,unknown>,message:string,reset:boolean){
  if(busy.current||loading||!snapshot)return
  busy.current=true;setSaving(true);setError('');setNotice('')
  let success=false
  try{
   await apiClient.post(action,payload)
   success=true
   if(active.current){
    if(reset){setEditing(null);setDraft(blank(snapshot.today))}
    setRemoving(null);setNotice(message)
   }
  }catch(e){if(active.current)setError(errText(e))}
  // Refresh after every mutation attempt, including a lost response; the
  // user can verify if the write was committed before trying again.
  if(active.current){
   if(success)await load()
   else {
    try{
     const current=await apiClient.get<ForecastSnapshot>('/api/cashflow-forecast')
     if(active.current)setSnapshot(current)
    }catch{if(active.current)setSnapshot(null)}
   }
  }
  busy.current=false;if(active.current)setSaving(false)
 }
 function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(!canSubmit)return
  const expense:Expense={date:draft.date,amount:Number(draft.amount),concept:draft.concept.trim(),paid:editing?.paid??false}
  if(editing)void mutate('cashflow.forecast.update',{row:editing.row,expected:editing,expense},'Gasto actualizado.',true)
  else void mutate('cashflow.forecast.create',{expense},'Gasto programado.',true)
 }
 function edit(p:PlannedExpense){
  setEditing(p);setDraft({date:p.date,amount:String(p.amount),concept:p.concept});setRemoving(null);setNotice('')
 }
 function cancelEdit(){setEditing(null);setDraft(blank(snapshot?.today));setRemoving(null)}
 const disabled=loading||saving
 const labelMode=numericBalance!==null&&validBalance?'Saldo':'Neto acumulado'
 return <div className="page cashflow-page cashflow-forecast-page">
  <section className="page-heading"><div><button type="button" className="cashflow-back" onClick={onBack}><ArrowLeft size={15}/> Volver a Resumen</button><p className="eyebrow">TESORERÍA · PREVISIÓN</p><h1>Pronóstico de Cashflow</h1><p>Planea tus pagos con los cobros futuros de las reservas y los movimientos registrados en Caja.</p></div><button type="button" className="cashflow-refresh" disabled={disabled} onClick={()=>void load()}><RefreshCw size={15}/> {loading?'Consultando…':'Actualizar'}</button></section>
  <div className="cashflow-forecast-nav">
   <div className="cashflow-chart-modes" role="group" aria-label="Vista de Cashflow"><button type="button" aria-pressed={false} disabled={saving} onClick={onActual}>Cashflow actual</button><button type="button" aria-pressed={true}>Pronóstico</button></div>
   <div className="cashflow-chart-modes" role="group" aria-label="Horizonte de pronóstico">{([30,60] as const).map(d=><button type="button" key={d} aria-pressed={horizon===d} onClick={()=>setHorizon(d)}>{d} días</button>)}</div>
  </div>
  {error&&<div role="alert" className="system-demo-banner">{error}</div>}
  {notice&&<div role="status" className="forecast-notice">{notice}</div>}
  {loading&&<div className="panel empty-panel-state" role="status">Consultando reservas, Caja y gastos programados…</div>}
  {!loading&&snapshot&&result&&<>
   <div className="forecast-balance-entry"><div><label htmlFor="forecast-balance">Saldo disponible hoy (opcional)</label><p>Introduce el efectivo y saldo bancario disponibles ahora para calcular cuánto dinero tendrás. Sin este dato, la gráfica muestra solo el flujo neto registrado y proyectado desde hace 30 días.</p></div><div className="forecast-input-wrap"><span>MXN</span><input id="forecast-balance" type="number" step="0.01" placeholder="Saldo real" value={balance} onChange={e=>setBalance(e.target.value)} aria-invalid={!validBalance}/></div></div>
   {!validBalance&&<p className="forecast-warning" role="alert">Saldo inválido. Introduce una cantidad de hasta dos decimales.</p>}
   <div className="cashflow-kpis forecast-kpis">
    <article><span>{numericBalance!==null&&validBalance?'Saldo disponible hoy':'Neto estimado · 30 días'}</span><strong>{mx(result.todayBalance)}</strong><small>{numericBalance!==null&&validBalance?'Saldo indicado por ti':'Entradas estimadas tras First Data menos gastos en Caja'}</small></article>
    <article><span>Entradas futuras netas</span><strong>{mx(result.receipts)}</strong><small>Reservas y cobros por liquidar · First Data 3.77% donde aplique</small></article>
    <article><span>Gastos programados</span><strong>{mx(result.expenses)}</strong><small>Hasta {dateLabel(result.end)}</small></article>
    <article className="cashflow-net"><span>{labelMode} al final</span><strong className={result.endBalance<0?'forecast-negative':''}>{mx(result.endBalance)}</strong><small>{dateLabel(result.end)}</small></article>
   </div>
   <div className="cashflow-kpis forecast-kpis">
    <article><span>Pendiente de liquidación</span><strong>{mx(snapshot.pendingSettlement??0)}</strong><small>Cobrado, aún no disponible</small></article>
    <article><span>Gastos vencidos</span><strong>{mx(result.overdueAmount)}</strong><small>{result.overdue} pagos pendientes</small></article>
    <article><span>Disponible si pagas vencidos</span><strong>{mx(result.endBalance-result.overdueAmount)}</strong><small>Al final del periodo</small></article>
   </div>
   <article className="panel forecast-expenses">
    <header><div><h2>Gastos programados</h2><p className="forecast-panel-description">Agrega los pagos que aún no realizas. No afectan Caja hasta que los registres allí.</p></div></header>
    <form className="forecast-form" onSubmit={submit}>
     <label>Fecha<input aria-label="Fecha de gasto" type="date" required min="2000-01-01" max="2099-12-31" value={draft.date} disabled={disabled} onChange={e=>setDraft(d=>({...d,date:e.target.value}))}/></label>
     <label>Concepto<input aria-label="Concepto del gasto" type="text" maxLength={250} required placeholder="Ej. salarios" value={draft.concept} disabled={disabled} onChange={e=>setDraft(d=>({...d,concept:e.target.value}))}/></label>
     <label>Monto (MXN)<input aria-label="Monto del gasto" type="number" min="0.01" max="10000000000" step="0.01" required placeholder="0.00" value={draft.amount} disabled={disabled} onChange={e=>setDraft(d=>({...d,amount:e.target.value}))}/></label>
     <button type="submit" className="forecast-primary" disabled={disabled||!canSubmit}>{saving?'Guardando…':editing?'Guardar cambios':'Añadir gasto'}</button>
     {editing&&<button type="button" className="forecast-secondary" disabled={saving} onClick={cancelEdit}>Cancelar</button>}
    </form>
    {snapshot.plans.length===0?<p className="forecast-empty">No hay gastos programados.</p>:<div className="table-scroll"><table className="forecast-table"><thead><tr><th>Fecha</th><th>Concepto</th><th>Monto</th><th>Acciones</th></tr></thead><tbody>{snapshot.plans.map(p=><tr key={p.row}>
     <td>{dateLabel(p.date)}{p.paid?<small>Pagado</small>:p.date<snapshot.today?<small className="forecast-negative">Vencido</small>:<small>{p.date>result.end?"Fuera del periodo":"Programado"}</small>}</td><td>{p.concept}</td><td>{mx(p.amount)}</td>
     <td>{removing===p.row?<div className="forecast-row-actions"><button type="button" className="forecast-secondary forecast-negative" disabled={disabled} onClick={()=>void mutate('cashflow.forecast.remove',{row:p.row,expected:p},'Gasto retirado del pronóstico.',editing?.row===p.row)}>Confirmar</button><button type="button" className="forecast-secondary" disabled={disabled} onClick={()=>setRemoving(null)}>Cancelar</button></div>:<div className="forecast-row-actions"><button type="button" className="forecast-secondary" disabled={disabled} onClick={()=>edit(p)}>{!p.paid&&p.date<snapshot.today?"Reprogramar":"Editar"}</button><button type="button" className="forecast-secondary" disabled={disabled} onClick={()=>void mutate("cashflow.forecast.update",{row:p.row,expected:p,expense:{...p,paid:!p.paid}},p.paid?"Gasto reabierto.":"Gasto marcado como pagado.",editing?.row===p.row)}>{p.paid?"Reabrir":"Marcar pagado"}</button><button type="button" className="forecast-secondary" disabled={disabled} onClick={()=>setRemoving(p.row)}>Quitar</button></div>}</td>
    </tr>)}</tbody></table></div>}
    <p className="forecast-footnote">Registra el pago en Caja y marca el gasto como pagado. Los vencidos permanecen como recordatorio y no se descuentan del pronóstico.</p>
    {snapshot.invalidPlans>0&&<p className="forecast-warning" role="alert">{snapshot.invalidPlans} filas de CASHFLOW_PRONOSTICO no son válidas y no se incluyen. Revísalas en HMS_IW.</p>}
   </article>
   <article className="panel forecast-chart">
    <header><div><h2>{labelMode} por fecha</h2><p className="forecast-panel-description">{dateLabel(snapshot.actual[0]?.date??snapshot.today)} – {dateLabel(result.end)}</p></div></header>
    <div className="forecast-chart-meta"><div><span>Entradas netas estimadas: <b>{mx(result.realIncome)}</b></span><span>Gastos registrados: <b>{mx(result.realExpense)}</b></span></div><div className="forecast-legend"><span><i/> Registrado · 30 días</span><span><i className="forecast-dashed"/> Pronóstico · {horizon} días</span></div></div>
    <div className="forecast-plot" role="region" aria-label="Línea de saldo registrado y pronosticado por fecha">
     <ResponsiveContainer width="100%" height="100%">
      <LineChart data={result.chart} margin={{top:14,right:18,bottom:8,left:4}}>
       <CartesianGrid stroke="#e1d9ca" vertical={false}/>
       <XAxis dataKey="key" tickFormatter={k=>shortDate(String(k).slice(0,10))} minTickGap={22} tick={{fontSize:11,fill:'#6f6a61'}} tickLine={false}/>
       <YAxis width={72} tickFormatter={(v:number)=>'$'+(Math.abs(v)>=1000?Number((v/1000).toFixed(1))+'k':v)} tick={{fontSize:11,fill:'#6f6a61'}} tickLine={false} axisLine={false}/>
       <ReferenceLine y={0} stroke="#b48677" strokeDasharray="3 3"/>
       <ReferenceLine x={snapshot.today+'-real'} stroke="#9b917f" strokeDasharray="4 4" label={{value:'Hoy',position:'insideTopRight',fill:'#6f6a61',fontSize:12}}/>
       <Tooltip content={({active,payload})=>{
        if(!active||!payload?.length)return null
        const d=payload[0].payload as typeof result.chart[number]
        const projected=d.key.endsWith('-forecast')
        return <div className="forecast-tooltip"><b>{dateLabel(d.date)} · {projected?'Previsto':'Registrado'}</b><span>Entradas: {mx(d.income)}</span><span>Gastos: {mx(d.expense)}</span><strong>{labelMode}: {mx((projected?d.forecast:d.actual)??0)}</strong></div>
       }}/>
       <Line type="linear" dataKey="actual" stroke="#4f694d" strokeWidth={2.5} dot={false} activeDot={{r:4}} isAnimationActive={false}/>
       <Line type="linear" dataKey="forecast" stroke="#8e794e" strokeDasharray="6 4" strokeWidth={2.5} dot={false} activeDot={{r:4}} isAnimationActive={false}/>
      </LineChart>
     </ResponsiveContainer>
    </div>
    <p className="forecast-footnote">Los cobros de lunes a jueves se liquidan al día siguiente; los de viernes a domingo, el lunes. Todos los métodos siguen la misma regla, sin festivos. Los gastos reales se descuentan el día registrado. Se estima una comisión First Data del 3.77% sobre pagos de reserva registrados con tarjeta y los cobros pronosticados de Expedia y Agoda. Si la comisión ya se registró como gasto, revisa la conciliación para evitar duplicarla. Programa por separado las comisiones e impuestos que aún debas pagar; no son depósitos bancarios confirmados.</p>
    {(result.excluded>0||snapshot.overdueReceivables>0||snapshot.undatedReservations>0||snapshot.unverifiedMovements>0)&&<p className="forecast-warning">{result.excluded>0&&`${result.excluded} reservas del periodo requieren conciliación y no se incluyen. `}{snapshot.overdueReceivables>0&&`${snapshot.overdueReceivables} reservas de llegadas anteriores tienen cobros estimados pendientes sin fecha futura confirmada. `}{snapshot.undatedReservations>0&&`${snapshot.undatedReservations} reservas sin fecha válida. `}{snapshot.unverifiedMovements>0&&`${snapshot.unverifiedMovements} movimientos de Caja sin estado confirmado excluidos.`}</p>}
   </article>
  </>}
 </div>
}
