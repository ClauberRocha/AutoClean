import { useFeatures } from '../session'
import { toast } from 'sonner'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns'
import { Link } from 'react-router-dom'
import { BookingPeriod } from '../components/BookingPeriod'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { db, day, dateLabel, money, result } from '../data'
import { chargeColumns, paymentMethods, paymentStatusLabels, type Charge, type Payment, type PaymentStatus } from '../payments'
import { useSession } from '../session'
import { Empty, Page, Skeleton } from '../ui'
import { PaymentDrawer } from './PaymentDrawer'
import { Commissions } from './Commissions'
import { ChartNoAxesCombined, Eye, EyeOff } from 'lucide-react'

const colors:Record<PaymentStatus,string>={
  pendente:'bg-destructive text-destructive-foreground hover:bg-destructive',
  parcial:'bg-accent text-accent-foreground hover:bg-accent',
  pago:'bg-green-200 text-green-950 hover:bg-green-200',
}
const pageSizes=[5,10,20,50]
type FinanceCharge=Charge & {recebimentos:Pick<Payment,'forma'|'recebido_em'>[]}

function lastReceiptTime(charge:FinanceCharge) {
  return charge.recebimentos.reduce((latest,payment)=>Math.max(latest,Date.parse(payment.recebido_em)),Number.NEGATIVE_INFINITY)
}

export default function Finance({businessName,logoUrl,color}:{businessName:string;logoUrl?:string;color:string}) {
  const features=useFeatures()
  const id=useSession()!.user.id
  const today=parseISO(day())
  const [start,setStart]=useState(()=>format(startOfMonth(today),'yyyy-MM-dd'))
  const [end,setEnd]=useState(()=>format(endOfMonth(today),'yyyy-MM-dd'))
  const [status,setStatus]=useState<PaymentStatus[]>([])
  const [size,setSize]=useState(5)
  const [requestedPage,setPage]=useState(1)
  const [selected,setSelected]=useState<string>()
  const [showReceived,setShowReceived]=useState(false)
  const [showDue,setShowDue]=useState(false)
  const [analyzing,setAnalyzing]=useState(false)
  const reportDialog=useRef<HTMLDialogElement>(null)
  const [report,setReport]=useState<string>()
  async function generate(){
    setAnalyzing(true)
    try{
      const {analysis}=await import('../analysis')
      const html=await analysis(id,businessName,logoUrl,color,end.slice(0,7))
      setReport(html)
      reportDialog.current?.showModal()
    }catch{
      toast.error('Não foi possível consultar o financeiro. Tente novamente.')
    }finally{setAnalyzing(false)}
  }
  const clearFilters=()=>{setStart(format(startOfMonth(today),'yyyy-MM-dd'));setEnd(format(endOfMonth(today),'yyyy-MM-dd'));setStatus([]);setPage(1)}
  const query=useQuery({
    queryKey:[id,'financeiro','periodo',start,end],
    queryFn:async({signal})=>{
      const rows:FinanceCharge[]=[]
      const next=format(addDays(parseISO(end),1),'yyyy-MM-dd')
      const size=250
      for(let offset=0;;offset+=size) {
        const page=await result<FinanceCharge[]>(db.from('cobrancas').select(`${chargeColumns},recebimentos!recebimentos_user_id_cobranca_id_fkey(forma,recebido_em)`)
          .gte('agendamentos.inicio',`${start}T00:00:00-03:00`).lt('agendamentos.inicio',`${next}T00:00:00-03:00`)
          .order('id').range(offset,offset+size-1).abortSignal(signal))
        rows.push(...page)
        if(page.length<size) return rows.filter(row=>row.agendamentos.status!=='cancelado' || Number(row.valor_pago)>0)
          .map(charge=>({charge,receivedAt:lastReceiptTime(charge)}))
          .sort((a,b)=>b.receivedAt-a.receivedAt || Date.parse(b.charge.agendamentos.inicio)-Date.parse(a.charge.agendamentos.inicio))
          .map(({charge})=>charge)
      }
    },
  })
  const completedQuery=useQuery({
    queryKey:[id,'financeiro','atendimentos-realizados',start,end],
    queryFn:()=>result<{id:string}[]>(db.from('agendamentos').select('id').in('status',['confirmado','concluido']).gte('inicio',`${start}T00:00:00-03:00`).lt('inicio',`${format(addDays(parseISO(end),1),'yyyy-MM-dd')}T00:00:00-03:00`)),
  })
  const rows=query.data ?? []
  const filtered=status.length?rows.filter(row=>status.includes(row.status)):rows
  const pages=Math.max(1,Math.ceil(filtered.length/size))
  const page=Math.min(requestedPage,pages)
  const offset=(page-1)*size
  const visible=filtered.slice(offset,offset+size)
  const amounts=rows.reduce((totals,row)=>({
    received:totals.received+Number(row.valor_pago),
    due:totals.due+(row.agendamentos.status==='cancelado'?0:Number(row.saldo)),
  }),{received:0,due:0})
  const completedCount=completedQuery.data?.length ?? 0

  return <Page title="Financeiro">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="heading">Financeiro</h1>
      {features.premium && <button type="button" className="btn" onClick={generate} disabled={analyzing}><ChartNoAxesCombined size={18} aria-hidden/>{analyzing?'Gerando…':'Gerar Análise'}</button>}
    </div>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Período pela data do atendimento ou início do ciclo</p>
        <BookingPeriod start={start} end={end} onChange={(from,to)=>{setStart(from);setEnd(to);setPage(1)}}/>
      </div>
      <div className="label relative"><span>Status do pagamento</span><details className="relative"><summary className="field flex min-w-40 cursor-pointer list-none items-center justify-between">{status.length?`${status.length} selecionado(s)`:'Todos'}<span aria-hidden>⌄</span></summary><div className="absolute right-0 z-20 mt-1 min-w-48 rounded-lg border border-border bg-background p-2 shadow-lg">{Object.entries(paymentStatusLabels).map(([key,label])=><label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-muted"><input type="checkbox" checked={status.includes(key as PaymentStatus)} onChange={event=>{setStatus(current=>event.target.checked?[...current,key as PaymentStatus]:current.filter(value=>value!==key));setPage(1)}}/>{label}</label>)}</div></details></div>
      <label className="label">Por página
        <select className="field" aria-label="Cobranças por página" value={size} onChange={event=>{setSize(Number(event.target.value));setPage(1)}}>
          {pageSizes.map(value=><option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <button type="button" className="btn secondary" onClick={clearFilters}>Limpar filtros</button>
    </div>
    {query.isPending?<Skeleton/>:query.isError?
      <Empty title="Não foi possível carregar o financeiro" text="Confira a conexão e tente novamente."><button type="button" className="btn" onClick={()=>void query.refetch()}>Recarregar</button></Empty>:
      <>
        <section aria-label="Resumo do período" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="card"><h2 className="text-sm text-muted-foreground">Atendimentos realizados</h2><p className="text-2xl font-bold">{completedCount}</p></Card>
          <Card className="card"><div className="flex items-center justify-between"><h2 className="text-sm text-muted-foreground">Recebido</h2><button type="button" className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label={showReceived?'Ocultar valor recebido':'Mostrar valor recebido'} title={showReceived?'Ocultar valor recebido':'Mostrar valor recebido'} onClick={()=>setShowReceived(value=>!value)}>{showReceived?<EyeOff size={18}/>:<Eye size={18}/>}</button></div><p className="text-2xl font-bold">{showReceived?money(amounts.received):'****'}</p></Card>
          <Card className="card"><div className="flex items-center justify-between"><h2 className="text-sm text-muted-foreground">A receber</h2><button type="button" className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label={showDue?'Ocultar valor a receber':'Mostrar valor a receber'} title={showDue?'Ocultar valor a receber':'Mostrar valor a receber'} onClick={()=>setShowDue(value=>!value)}>{showDue?<EyeOff size={18}/>:<Eye size={18}/>}</button></div><p className="text-2xl font-bold">{showDue?money(amounts.due):'****'}</p></Card>
        </section>
        {!visible.length?<Empty title="Nenhuma cobrança encontrada" text="Altere o período ou o status para consultar outros pedidos."><Link className="btn secondary" to="/app/agenda">Abrir agenda</Link></Empty>:
          <><div className="card overflow-hidden !p-0">
            <Table aria-label="Cobranças e recebimentos">
              <TableHeader><TableRow>
                <TableHead scope="col">Cliente</TableHead><TableHead scope="col">Atendimento</TableHead><TableHead scope="col">Total</TableHead>
                <TableHead scope="col">Recebido</TableHead>{features.pro && <TableHead scope="col">Lavador / comissão</TableHead>}<TableHead scope="col">Saldo</TableHead><TableHead scope="col">Status</TableHead><TableHead scope="col">Ação</TableHead>
              </TableRow></TableHeader>
              <TableBody>{visible.map(row=><TableRow key={row.id}>
                <TableCell><strong>{row.agendamentos.cliente}</strong>{row.agendamentos.placa_veiculo && <p className="text-xs text-muted-foreground">{row.agendamentos.placa_veiculo}</p>}</TableCell>
                <TableCell><span className="whitespace-nowrap">{dateLabel(row.agendamentos.inicio)}</span><p className="text-xs text-muted-foreground">{row.agendamentos.plano_id?'Mensalidade':row.agendamentos.servicos.nome}</p></TableCell>
                <TableCell className="whitespace-nowrap">{money(Number(row.total))}</TableCell>
                <TableCell className="whitespace-nowrap">{money(Number(row.valor_pago))}</TableCell>
                {features.pro && <TableCell>{row.agendamentos.lavadores ? <><strong>{row.agendamentos.lavadores.nome}</strong><p className="text-xs text-muted-foreground">{money(row.agendamentos.lavadores.comissao_tipo==='fixa'?Number(row.agendamentos.lavadores.comissao):Number(row.valor_servico)*Number(row.agendamentos.lavadores.comissao)/100)}</p></> : <span className="text-muted-foreground">—</span>}</TableCell>}
                <TableCell className="whitespace-nowrap">{row.agendamentos.status==='cancelado'?'—':money(Number(row.saldo))}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Badge className={colors[row.status]}>{paymentStatusLabels[row.status]}</Badge>
                    {row.status==='pago' && row.recebimentos.length>0 &&
                      <span className="text-sm">{[...new Set(row.recebimentos.map(payment=>paymentMethods[payment.forma]))].join(' + ')}</span>}
                  </div>
                  {row.agendamentos.status==='cancelado' && <p className="text-xs text-muted-foreground">Pedido cancelado</p>}
                </TableCell>
                <TableCell><button type="button" className="btn secondary whitespace-nowrap" onClick={()=>setSelected(row.agendamento_id)}>{row.status==='pago' || row.agendamentos.status==='cancelado'?'Ver recebimentos':'Abrir cobrança'}</button></TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div>
          <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Paginação do Financeiro">
            <p className="text-sm text-muted-foreground" aria-live="polite">{offset+1}–{Math.min(offset+size,filtered.length)} de {filtered.length} · Página {page} de {pages}</p>
            <div className="flex gap-2">
              <button type="button" className="btn secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button>
              <button type="button" className="btn secondary" disabled={page===pages} onClick={()=>setPage(page+1)}>Próxima</button>
            </div>
          </nav></>}
      </>}
    <dialog ref={reportDialog} aria-label="Análise financeira" onClose={()=>setReport(undefined)}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 p-0">
      {report && <iframe title="Análise financeira" srcDoc={report} className="block size-full border-0"
        onLoad={event=>{
          const back=event.currentTarget.contentDocument?.getElementById('back')
          if(back) back.onclick=()=>reportDialog.current?.close()
        }}/>}
    </dialog>
    {features.pro && <Commissions start={start} end={end}/>}
    {selected && <PaymentDrawer bookingId={selected} businessName={businessName} logoUrl={logoUrl} close={()=>setSelected(undefined)}/>}
  </Page>
}
