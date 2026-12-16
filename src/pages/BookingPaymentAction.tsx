import { useQuery } from '@tanstack/react-query'
import { money } from '../data'
import { chargeKey, loadCharge, paymentStatusLabels } from '../payments'
import { useSession } from '../session'

export function BookingPaymentAction({bookingId,monthly,open}:{bookingId:string;monthly:boolean;open:()=>void}) {
  const user=useSession()!.user.id
  const query=useQuery({queryKey:chargeKey(user,bookingId),queryFn:()=>loadCharge(bookingId)})
  const charge=query.data
  return <section className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm" aria-label="Pagamento do agendamento">
    <div className="mr-auto">
      <p className={`font-semibold ${charge?.status==='pendente'?'text-destructive':''}`}>{monthly?'Mensalidade':'Pagamento'}{charge?` · ${paymentStatusLabels[charge.status]}`:''}</p>
      {charge && <p className="text-muted-foreground">{charge.status==='pago'?`Recebido ${money(Number(charge.valor_pago))}`:`Saldo ${money(Number(charge.saldo))}`}</p>}
    </div>
    <button type="button" className={charge?.status==='pago'?'btn secondary':'btn'} onClick={open}>
      {charge?.status==='pago'?'Ver recebimentos':monthly?'Registrar mensalidade':'Registrar pagamento'}
    </button>
  </section>
}
