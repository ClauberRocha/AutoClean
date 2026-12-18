import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery,useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { db,result,money,dateLabel } from '../data'
import { loadCharge } from '../payments'
import { useSession } from '../session'
import { Empty,Skeleton } from '../ui'

type Subscription={id:string;cliente:string;inicio_ciclo:string;lavagens:number;valor:number;status:string;paymentStatus?:'pendente'|'parcial'|'pago';bookingCount:number}
export function Subscriptions({openPayment}:{openPayment:(bookingId:string)=>void}) {
  const id=useSession()!.user.id
  const cache=useQueryClient()
  const [busy,setBusy]=useState(false)
  const query=useQuery({queryKey:[id,'assinaturas'],queryFn:async()=>{
    const subscriptions=await result<Subscription[]>(db.from('assinaturas').select('id,cliente,inicio_ciclo,lavagens,valor,status').order('inicio_ciclo',{ascending:false}))
    const bookings=await result<{id:string;assinatura_id:string;ciclo_mensal:string|null;inicio_original:string|null;inicio:string;valor:number;status:string}[]>(db.from('agendamentos').select('id,assinatura_id,ciclo_mensal,inicio_original,inicio,valor,status').in('assinatura_id',subscriptions.map(item=>item.id)).neq('status','cancelado'))
    const charges=await Promise.all(bookings.filter(booking=>booking.valor>0).map(async booking=>({booking,charge:await loadCharge(booking.id)})))
    return subscriptions.map(item=>({
      ...item,
      bookingCount:bookings.filter(booking=>booking.assinatura_id===item.id).length,
      paymentStatus:charges.find(({booking})=>booking.assinatura_id===item.id && Date.parse(booking.ciclo_mensal??booking.inicio_original??booking.inicio)===Date.parse(item.inicio_ciclo))?.charge?.status
    }))
  }})
  async function openMonthlyPayment(item:Subscription) {
    setBusy(true)
    try {
      const booking=await result<{id:string}|null>(db.from('agendamentos').select('id').eq('assinatura_id',item.id)
        .or(`ciclo_mensal.eq.${item.inicio_ciclo},and(ciclo_mensal.is.null,inicio_original.eq.${item.inicio_ciclo}),and(ciclo_mensal.is.null,inicio_original.is.null,inicio.eq.${item.inicio_ciclo})`).gt('valor',0).maybeSingle())
      if(booking) openPayment(booking.id)
      else toast.info('Ainda não há uma cobrança para este ciclo.')
    } catch { toast.error('Não foi possível abrir a mensalidade. Tente novamente.') }
    finally {setBusy(false)}
  }
  async function change(item:Subscription,renew:boolean) {
    setBusy(true)
    try {
      if(renew) await result(db.rpc('renovar_assinatura',{p_id:item.id}))
      else await result(db.from('assinaturas').update({status:'encerrada'}).eq('id',item.id).eq('status','ativa').select('id').single())
      await Promise.all([cache.invalidateQueries({queryKey:[id,'assinaturas']}),cache.invalidateQueries({queryKey:[id,'agenda']}),cache.invalidateQueries({queryKey:[id,'financeiro']})])
      toast.success(renew?'Ciclo renovado. Confira as lavagens e eventuais pendências na Agenda.':'Assinatura encerrada. As lavagens já agendadas seguem na agenda.')
    } catch(error) {
      toast.error((error as {code?:string}).code==='23P01'?'Há conflito de horário no próximo ciclo.':'Não foi possível atualizar a assinatura. Confira a data do ciclo.')
    } finally {setBusy(false)}
  }
  return <section className="space-y-3"><h2 className="text-xl">Assinaturas mensais</h2>
    {query.isPending ? <Skeleton/> : query.isError ? <Empty title="Assinaturas indisponíveis" text="Tente consultar os dados novamente."><button className="btn" onClick={()=>void query.refetch()}>Recarregar</button></Empty> :
      !query.data.length ? <Empty title="Sem assinaturas" text="As assinaturas aparecem aqui quando você confirma um pedido de plano mensal."><Link className="btn" to="/app/catalogo?secao=planos">Gerenciar planos</Link></Empty> :
      <ul className="grid gap-3">{query.data.map(item=><li key={item.id} className="card space-y-3">
        <h3>{item.cliente}</h3><p className="text-sm text-muted-foreground">{item.status==='ativa'?'Ativa':'Encerrada'} · {item.lavagens} lavagens · {money(item.valor)}/mês</p>
        <p className="text-sm">Último ciclo agendado em {dateLabel(item.inicio_ciclo)}</p>
        {item.paymentStatus!=='pago' ? <button type="button" className="btn secondary" disabled={busy} onClick={()=>void openMonthlyPayment(item)}>Receber mensalidade</button> : item.bookingCount>=item.lavagens ? <button type="button" className="btn" disabled={busy} onClick={()=>void change(item,true)}>Renovar assinatura</button> : <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">Mensalidade já recebida</p>}
        {item.status==='ativa' && item.bookingCount<item.lavagens && <div className="flex flex-wrap gap-2"><button className="btn" disabled={busy} onClick={()=>void change(item,true)}>Agendar próximo ciclo</button><button className="btn secondary" disabled={busy} onClick={()=>void change(item,false)}>Encerrar assinatura</button></div>}
      </li>)}</ul>}
  </section>
}
