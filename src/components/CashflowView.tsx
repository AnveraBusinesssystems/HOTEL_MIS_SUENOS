import { useEffect, useState } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, percent } from '../utils'
import { apiClient } from '../services/apiClient'
import './CashflowView.css'
import { CashflowForecastView } from './CashflowForecastView'

type Amounts = {
 reservations:number; revenue:number; taxes:number; gross:number; modeledRevenue:number; modeledGross:number;
 commission:number; commissionVat:number; withheldVat:number; withheldIsr:number; withheldOther:number;
 withheldCommission:number; collect:number; processorFee:number; bankCollect:number; bankAvailable:number; reserveCommission:number; reserveTax:number; available:number;
 unmodeledRevenue:number; unmodeledGross:number; review:number
}
type Channel = Amounts & {name:string}
type ArrivalAmounts = {reservations:number;gross:number;collect:number;processorFee:number;bankCollect:number;bankAvailable:number;available:number;unmodeledGross:number;review:number;pendingBalance:number;balanceUnknown:number;pendingCollect:number;pendingBankCollect:number;pendingCollectUnknown:number}
type ArrivalDay = ArrivalAmounts & {date:string}
type Snapshot = { dailyArrivals?:ArrivalDay[]; arrivalTotals?:ArrivalAmounts; period:string; channels:Channel[]; totals:Amounts; summaryRevenue:number|null; delta:number|null; generatedAt:string }
const description:Record<string,string> = {
 Expedia:'Escenario Expedia: comisión promedio 21% + IVA sobre comisión (3.36% de base); IVA 16% e ISR 2.5% retenidos, ISH 5% por apartar. First Data: 3.77% estimado sobre el cobro recibido.',
 Agoda:'Comisión descontada (22% de la tarifa base); impuestos recibidos se apartan. First Data: 3.77% estimado sobre el cobro recibido.',
 Airbnb:'Escenario provisional: comisión 16% e IVA 16% de tarifa base descontados; otras retenciones por confirmar.',
 Directo:'Sin comisión OTA. Apartar impuestos registrados. Revisar origen de reservas ingresadas manualmente.',
 Booking:'Reservas existentes; condiciones de liquidación sin verificar.',
 Otros:'Canal sin condiciones de liquidación verificadas.'
}
const mx=(v:number)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:2}).format(v)
export function CashflowView({period,onBack}:{period:string;onBack:()=>void}){
 const [view,setView]=useState<'actual'|'forecast'>('actual')
 return view==='forecast'?<CashflowForecastView onBack={onBack} onActual={()=>setView('actual')}/>:<ActualCashflowView period={period} onBack={onBack} onForecast={()=>setView('forecast')}/>
}
function ActualCashflowView({period,onBack,onForecast}:{period:string;onBack:()=>void;onForecast:()=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [revision,setRevision]=useState(0)
 const [arrivalMode,setArrivalMode]=useState<'cumulative'|'individual'>('cumulative')
 useEffect(()=>{
  const controller=new AbortController()
  setLoading(true);setError('')
  apiClient.get<Snapshot>('/api/cashflow',{period},controller.signal)
   .then(value=>{if(!controller.signal.aborted)setSnapshot(value)})
   .catch(e=>{if(!controller.signal.aborted){setSnapshot(null);setError(e instanceof Error?e.message:'Error de conexión')}})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return ()=>controller.abort()
 },[period,revision])
 const title=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(period+'-01T00:00:00Z'))
 const t=snapshot?.totals
 const arrivalTotals=snapshot?.arrivalTotals
 const dailyArrivals=snapshot?.dailyArrivals??[]
 let runningCents=0
 const arrivalChartData=dailyArrivals.map(d=>{
  runningCents+=Math.round(d.bankCollect*100)
  return {date:d.date,collect:d.bankCollect,cumulative:runningCents/100}
 })
 const dateLabel=(day:string)=>new Intl.DateTimeFormat('es-MX',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z'))
 return <div className="page cashflow-page">
  <section className="page-heading"><div><button className="cashflow-back" onClick={onBack}><ArrowLeft size={15}/> Volver a Resumen</button><p className="eyebrow">TESORERÍA · PREVISIÓN</p><h1>Cashflow de ingresos</h1><p>{title} · Entradas por llegada y liquidaciones por estancia.</p></div><button className="cashflow-refresh" disabled={loading} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={15}/> {loading?'Consultando…':'Actualizar'}</button></section>
  <div className="cashflow-forecast-nav"><div className="cashflow-chart-modes" role="group" aria-label="Vista de Cashflow"><button type="button" aria-pressed={true}>Cashflow actual</button><button type="button" aria-pressed={false} onClick={onForecast}>Pronóstico</button></div></div>
  {error&&<div className="system-demo-banner" role="alert">{error}</div>}
  {loading&&<div className="panel empty-panel-state" role="status">Calculando liquidaciones por canal…</div>}
  {!loading&&snapshot&&t&&<>
   <header className="cashflow-stay-heading"><h2>Liquidaciones por noches de estancia</h2><p>Resumen financiero mensual prorrateado por noches.</p></header>
   <div className="cashflow-kpis">
    <article><span>Ingreso de habitaciones</span><strong>{money(t.revenue)}</strong><small>Igual a Resumen, por noches del mes</small></article>
    <article><span>Importe total registrado</span><strong>{money(t.gross)}</strong><small>Incluye impuestos y extras registrados</small></article>
    <article><span>Cobro esperado modelado</span><strong>{money(t.collect)}</strong><small>Antes de First Data, sin importes por conciliar</small></article>
    <article><span>Comisión First Data (3.77%)</span><strong>{money(t.processorFee)}</strong><small>Estimación para Expedia y Agoda</small></article>
    <article><span>Depósito neto estimado</span><strong>{money(t.bankCollect)}</strong><small>Después de First Data donde aplique</small></article>
    <article><span>Apartar para comisiones</span><strong>{money(t.reserveCommission)}</strong><small>Provisión de comisiones pendientes</small></article>
    <article><span>Apartar para impuestos</span><strong>{money(t.reserveTax)}</strong><small>Impuestos recibidos no retenidos</small></article>
    <article className="cashflow-net"><span>Disponible estimado</span><strong>{money(t.bankAvailable)}</strong><small>Antes de gastos operativos</small></article>
   </div>
   <article className="panel cashflow-notice"><header><div><span>CONTROL DE CONCILIACIÓN</span><h2>Estimaciones, no cobros verificados</h2></div></header><p>{money(t.unmodeledRevenue)} de ingreso base y {money(t.unmodeledGross)} de importe total requieren conciliación ({t.review} reservas). Los totales de cobro, comisiones, retenciones y disponible incluyen solo las reservas modeladas. Expedia se estima con impuestos al huésped del 21% sobre hospedaje, sin impuesto ambiental; el total modelado puede diferir del registrado. Las comisiones pueden estar ya descontadas en algunas liquidaciones: el cobro antes de comisiones es una estimación, no un depósito. Se estima un descuento First Data del 3.77% sobre el cobro de Expedia y Agoda; no se aplica automáticamente a Airbnb ni Directo. Airbnb es provisional; Directo puede contener reservas OTA manuales. No se calcula una obligación fiscal definitiva.</p>{snapshot.delta!==null&&Math.abs(snapshot.delta)>.05&&<p role="alert">Diferencia con Resumen: {mx(snapshot.delta)}. Verificar periodos y estados.</p>}</article>
   <article className="panel"><header><div><span>ORIGEN DE INGRESOS</span><h2>Distribución por canal</h2></div></header><div className="cashflow-bars">{snapshot.channels.filter(c=>c.reservations).map(c=><div key={c.name}><div className="cashflow-bar-label"><b>{c.name}</b><span>{mx(c.revenue)} · {percent(t.revenue?c.revenue/t.revenue*100:0,2)}</span></div><div className="cashflow-track"><i style={{width:(t.revenue?Math.max(0,c.revenue/t.revenue*100):0)+'%'}}/></div></div>)}</div></article>
   <article className="panel"><header><div><span>LIQUIDACIÓN Y RESERVAS DE EFECTIVO</span><h2>Desglose por agencia</h2></div></header><p className="cashflow-scroll-hint">Desliza la tabla hacia los lados para ver todas las columnas, o consulta las tarjetas por agencia abajo.</p><div className="table-scroll" tabIndex={0} role="region" aria-label="Desglose por agencia, tabla desplazable"><table className="cashflow-table"><thead><tr>{['Canal','Ingreso base','Impuestos registrados','Total registrado','Comisión + IVA modelada','Retenciones fiscales modeladas','Comisión descontada','Cobro esperado','First Data (3.77%)','Depósito neto estimado','Apartar comisión','Apartar impuestos','Disponible estimado','Importe sin conciliar'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{snapshot.channels.filter(c=>c.reservations).map(c=><tr key={c.name}><td><b>{c.name}</b><small>{c.reservations} reservas · {c.review} por revisar</small></td>{[c.revenue,c.taxes,c.gross,c.commission+c.commissionVat,c.withheldVat+c.withheldIsr+c.withheldOther,c.withheldCommission,c.collect,c.processorFee,c.bankCollect,c.reserveCommission,c.reserveTax,c.bankAvailable,c.unmodeledGross].map((v,i)=><td key={i}>{i>=3&&i<=11&&c.modeledRevenue===0?'—':mx(v)}</td>)}</tr>)}</tbody><tfoot><tr><td><b>Total</b></td>{[t.revenue,t.taxes,t.gross,t.commission+t.commissionVat,t.withheldVat+t.withheldIsr+t.withheldOther,t.withheldCommission,t.collect,t.processorFee,t.bankCollect,t.reserveCommission,t.reserveTax,t.bankAvailable,t.unmodeledGross].map((v,i)=><td key={i}><b>{mx(v)}</b></td>)}</tr></tfoot></table></div></article>
   <section className="cashflow-channel-grid">{snapshot.channels.filter(c=>c.reservations).map(c=><article className="panel cashflow-channel" key={c.name}><header><div><span>{c.name.toUpperCase()}</span><h2>{c.name==='Booking'||c.name==='Otros'?'Por conciliar': 'Flujo esperado'}</h2></div></header><p>{description[c.name]}</p><dl><div><dt>Ingreso base registrado</dt><dd>{mx(c.revenue)}</dd></div><div><dt>Impuestos registrados</dt><dd>{mx(c.taxes)}</dd></div><div><dt>Total registrado</dt><dd>{mx(c.gross)}</dd></div><div><dt>Ingreso base modelado</dt><dd>{mx(c.modeledRevenue)}</dd></div><div><dt>Total modelado con impuestos</dt><dd>{mx(c.modeledGross)}</dd></div><div><dt>IVA retenido</dt><dd>{mx(c.withheldVat)}</dd></div><div><dt>ISR retenido</dt><dd>{mx(c.withheldIsr)}</dd></div><div><dt>Comisión base</dt><dd>{mx(c.commission)}</dd></div><div><dt>IVA sobre comisión</dt><dd>{mx(c.commissionVat)}</dd></div><div><dt>Comisión descontada</dt><dd>{mx(c.withheldCommission)}</dd></div><div><dt>Cobro esperado</dt><dd>{mx(c.collect)}</dd></div><div><dt>First Data (3.77%)</dt><dd>{mx(c.processorFee)}</dd></div><div><dt>Depósito neto estimado</dt><dd>{mx(c.bankCollect)}</dd></div><div><dt>Apartar para comisiones</dt><dd>{mx(c.reserveCommission)}</dd></div><div><dt>Apartar para impuestos</dt><dd>{mx(c.reserveTax)}</dd></div><div className="cashflow-line-total"><dt>Disponible estimado</dt><dd>{mx(c.bankAvailable)}</dd></div><div><dt>Importe sin conciliar</dt><dd>{mx(c.unmodeledGross)}</dd></div></dl></article>)}</section>
   <p className="cashflow-footnote">Las reservas que abarcan dos meses se prorratean por noches. El cobro real puede ocurrir en otro mes. Los porcentajes son escenarios basados en las liquidaciones observadas, no acreditamientos fiscales ni pagos confirmados.</p>
   {arrivalTotals&&<article className="panel cashflow-arrivals">
    <header><div><span>PROYECCIÓN DIARIA</span><h2>Entradas por fecha de llegada</h2></div></header>
    <p className="cashflow-arrival-note">Se asigna el importe completo de cada reserva a su check-in, incluso si la estancia termina en otro mes. Se excluyen cancelaciones y no-shows. El cobro modelado supone liquidación al llegar; incluye importes ya pagados y no confirma depósitos bancarios. El cobro pendiente estimado aplica el saldo registrado (o el monto pagado disponible) proporcionalmente al cobro modelado y excluye importes sin conciliar.</p>
    <div className="cashflow-kpis cashflow-arrival-kpis">
     <article><span>Total de reservas que llegan</span><strong>{mx(arrivalTotals.gross)}</strong><small>{arrivalTotals.reservations} reservas</small></article>
     <article><span>Cobro modelado</span><strong>{mx(arrivalTotals.collect)}</strong><small>{mx(arrivalTotals.unmodeledGross)} sin conciliar</small></article>
     <article><span>First Data (3.77%)</span><strong>{mx(arrivalTotals.processorFee)}</strong><small>Estimación sobre Expedia y Agoda</small></article>
     <article><span>Depósito neto estimado</span><strong>{mx(arrivalTotals.bankCollect)}</strong><small>Después de First Data donde aplique</small></article>
     <article><span>Depósito pendiente estimado</span><strong>{mx(arrivalTotals.pendingBankCollect)}</strong><small>{arrivalTotals.pendingCollectUnknown?arrivalTotals.pendingCollectUnknown+' reservas modeladas sin saldo ni pago informado':'Descontando los pagos registrados'}</small></article>
     <article className="cashflow-net"><span>Disponible estimado</span><strong>{mx(arrivalTotals.bankAvailable)}</strong><small>Después de comisiones e impuestos modelados</small></article>
    </div>
    <div className="cashflow-arrival-chart">
     <div className="cashflow-chart-toolbar">
      <h3>Depósitos netos estimados</h3>
      <div className="cashflow-chart-modes" role="group" aria-label="Modo de proyección">
       <button type="button" aria-pressed={arrivalMode==='cumulative'} onClick={()=>setArrivalMode('cumulative')}>Cumulativo</button>
       <button type="button" aria-pressed={arrivalMode==='individual'} onClick={()=>setArrivalMode('individual')}>Individual</button>
      </div>
     </div>
     <div className="cashflow-chart-plot" role="region" aria-label={arrivalMode==='cumulative'?'Depósitos netos estimados acumulados por fecha':'Depósitos netos estimados individuales por fecha'}>
      <ResponsiveContainer width="100%" height="100%">
       <LineChart data={arrivalChartData} margin={{top:12,right:16,bottom:8,left:0}}>
        <CartesianGrid stroke="#e1d9ca" vertical={false}/>
        <XAxis dataKey="date" tickFormatter={(day:string)=>Number(day.slice(8))+'/'+Number(day.slice(5,7))} minTickGap={16} tick={{fontSize:11,fill:'#6f6a61'}} tickLine={false} axisLine={{stroke:'#d8cdbd'}}/>
        <YAxis width={64} tickFormatter={(value:number)=>'$'+(Math.abs(value)>=1000?Number((value/1000).toFixed(1))+'k':value)} tick={{fontSize:11,fill:'#6f6a61'}} tickLine={false} axisLine={false}/>
        <Tooltip labelFormatter={(label)=>dateLabel(String(label))} formatter={(value)=>[mx(Number(value)),arrivalMode==='cumulative'?'Depósito neto acumulado':'Depósito neto del día']} contentStyle={{background:'#f8f5ee',border:'1px solid #d8cdbd',borderRadius:0}}/>
        <Line type="linear" dataKey={arrivalMode==='cumulative'?'cumulative':'collect'} stroke="#667858" strokeWidth={2.5} dot={{r:2,fill:'#667858',strokeWidth:0}} activeDot={{r:5}} isAnimationActive={false}/>
       </LineChart>
      </ResponsiveContainer>
     </div>
    </div>
   </article>}
  </>}
 </div>
}
