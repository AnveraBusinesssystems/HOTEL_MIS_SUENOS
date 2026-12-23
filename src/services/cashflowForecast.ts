export type Expense = { date:string; amount:number; concept:string; paid?:boolean }
export type PlannedExpense = Expense & {row:number}
export type ForecastSnapshot = {
 today:string
 pendingSettlement?:number
 actual:{date:string;income:number;expense:number}[]
 future:{date:string;receipts:number;excluded:number}[]
 plans:PlannedExpense[]
 invalidPlans:number
 undatedReservations:number
 overdueReceivables:number
 unverifiedMovements:number
 generatedAt:string
}
export type Horizon = 30 | 60
const cents=(n:number)=>Math.round(n*100)

export function calculateForecast(snapshot:ForecastSnapshot,horizon:Horizon,currentBalance:number|null){
 const days=snapshot.future.slice(0,horizon)
 const end=days.at(-1)?.date??snapshot.today
 const overduePlans=snapshot.plans.filter(p=>!p.paid&&p.date<snapshot.today)
 const planned=snapshot.plans.filter(p=>!p.paid&&p.date>=snapshot.today&&p.date<=end)
 const expensesByDate=new Map<string,number>()
 for(const p of planned){
  // A still-listed past expense is outstanding, not a historical transaction.
  const date=p.date<snapshot.today?snapshot.today:p.date
  expensesByDate.set(date,(expensesByDate.get(date)??0)+cents(p.amount))
 }
 const realIncome=snapshot.actual.reduce((s,d)=>s+cents(d.income),0)
 const realExpense=snapshot.actual.reduce((s,d)=>s+cents(d.expense),0)
 const realNet=realIncome-realExpense
 const starting=currentBalance===null?0:cents(currentBalance)-realNet
 let running=starting
 const history:{key:string;date:string;actual:number|null;forecast:number|null;income:number;expense:number}[]=snapshot.actual.map(d=>{
  running+=cents(d.income)-cents(d.expense)
  return {key:d.date+'-real',date:d.date,actual:running/100,forecast:null as number|null,income:d.income,expense:d.expense}
 })
 const todayBalance=running/100
 // Bridge both series at the actual balance today. Future day one contains only
 // remaining receipts and listed future expenses; today's recorded cash is not added again.
 const last=history.at(-1)
 if(last)last.forecast=todayBalance
 const chart=[...history,...days.map(d=>{
  const expense=expensesByDate.get(d.date)??0
  running+=cents(d.receipts)-expense
  return {key:d.date+'-forecast',date:d.date,actual:null,forecast:running/100,income:d.receipts,expense:expense/100}
 })]
 return {chart,todayBalance,endBalance:running/100,realIncome:realIncome/100,realExpense:realExpense/100,
  receipts:days.reduce((s,d)=>s+cents(d.receipts),0)/100,expenses:[...expensesByDate.values()].reduce((a,b)=>a+b,0)/100,
  excluded:days.reduce((s,d)=>s+d.excluded,0),overdue:overduePlans.length,overdueAmount:overduePlans.reduce((s,p)=>s+cents(p.amount),0)/100,end}
}
