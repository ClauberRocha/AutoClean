import template from './analysis.html?raw'
import charts from '../node_modules/chart.js/dist/chart.umd.min.js?raw'
import capture from '../node_modules/html2canvas/dist/html2canvas.min.js?raw'
import pdf from '../node_modules/pdf-lib/dist/pdf-lib.min.js?raw'
import { day, db, result } from './data'
import { commissionFor } from './commission'
import { loadReceiptLogo } from './receiptLogo'

type Charge={total:number;saldo:number;valor_pago:number;taxa:number;desconto:number}
type Job={inicio:string;conclusao_real:string|null;status:string;valor:number;
  lavadores:{ativo:boolean;comissao:number;comissao_tipo:string}|null;
  servicos:{nome:string}|null;cobrancas:Charge|Charge[]|null}
type Receipt={recebido_em:string;valor:number;forma:string}

async function readAll<T>(table:string,columns:string,id:string){
  const rows:T[]=[]
  for(let offset=0;;offset+=250){
    const chunk=await result<T[]>(db.from(table).select(columns).eq('user_id',id)
      .order('id').range(offset,offset+249))
    rows.push(...chunk)
    if(chunk.length<250) return rows
  }
}
function emptyMonth(){
  return {billed:0,sales:0,cash:0,due:0,paid:0,finished:0,canceled:0,completedBills:0,
    open:0,demo:0,demoCount:0,discounts:0,fees:0,commission:0,noWasher:0,missing:0,noTime:0,confirmed:0,
    days:{} as Record<string,number>,methods:{} as Record<string,number>,services:Object.create(null) as Record<string,number>}
}
const cents=(x:number)=>Math.round(Number(x)*100)
export function summarize(jobs:Job[],receipts:Receipt[]){
  const months:Record<string,ReturnType<typeof emptyMonth>>={}
  const month=(date:string)=>months[date.slice(0,7)]??=emptyMonth()
  for(const j of jobs){
    const start=day(new Date(j.inicio))
    const m=month(start)
    const c=Array.isArray(j.cobrancas)?j.cobrancas[0]:j.cobrancas
    if(c) m.paid+=cents(c.valor_pago)
    if(j.status==='cancelado'){m.canceled++;continue}
    if(c){
      m.billed+=cents(c.total)
      m.due+=cents(c.saldo)
      if(c.saldo>0) m.open++
      if(/\bteste\b|demonstração/i.test(j.servicos?.nome??'')){m.demo+=cents(c.valor_pago);m.demoCount++}
      m.discounts+=cents(c.desconto)
      m.fees+=cents(c.taxa)
      m.sales++
      if(j.status==='concluido') m.completedBills+=cents(c.total)
      if(j.status==='confirmado') m.confirmed+=cents(c.total)
    }else if(j.valor>0 && ['concluido','confirmado'].includes(j.status)) m.missing++
    if(j.status!=='concluido') continue
    if(j.lavadores?.ativo) m.commission+=cents(commissionFor(j.lavadores,j.valor))
    else m.noWasher++
    const date=j.conclusao_real?day(new Date(j.conclusao_real)):start
    const done=month(date)
    done.finished++
    if(!j.conclusao_real) done.noTime++
    const name=j.servicos?.nome??'Sem identificação'
    done.services[name]=(done.services[name]??0)+1
    done.days[date]=(done.days[date]??0)+1
  }
  for(const r of receipts){
    const m=month(day(new Date(r.recebido_em)))
    m.cash+=cents(r.valor)
    m.methods[r.forma]=(m.methods[r.forma]??0)+cents(r.valor)
  }
  return months
}
export function buildReport(payload:object){
  const scripts=[charts,capture,pdf].map(lib=>'<script>'+lib.replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n')
  return template.replace('/*PAYLOAD*/',()=>JSON.stringify(payload).replaceAll('<','\\u003c'))
    .replace('<!--LIBS-->',()=>scripts)
}

export async function analysis(id:string,name:string,logoUrl:string|undefined,color:string,initial:string){
  const [jobs,receipts,png]=await Promise.all([
    readAll<Job>('agendamentos','inicio,conclusao_real,status,valor,servicos(nome),lavadores(ativo,comissao,comissao_tipo),cobrancas(total,valor_pago,saldo,desconto,taxa)',id),
    readAll<Receipt>('recebimentos','valor,recebido_em,forma',id),
    loadReceiptLogo(logoUrl),
  ])
  let logo=''
  if(png){
    let str=''
    for(const byte of png) str+=String.fromCharCode(byte)
    logo='data:image/png;base64,'+btoa(str)
  }
  return buildReport({months:summarize(jobs,receipts),name,logo,color,today:day(),initial,back:location.origin+'/app/financeiro'})
}
