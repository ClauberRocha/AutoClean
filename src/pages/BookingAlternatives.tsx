import { useQuery } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { availableBookingTimes, db, day, dateLabel, result, whatsapp, type Booking } from '../data'
import { useSession } from '../session'
import { Skeleton } from '../ui'

export function BookingAlternatives({booking,slug,close}:{booking:Booking;slug:string;close:()=>void}) {
  const userId=useSession()!.user.id
  const today=day()
  const requestedDay=day(new Date(booking.inicio))
  const start=requestedDay>today ? requestedDay : today
  const query=useQuery({
    queryKey:['availability',slug,booking.servico_id,start,7,booking.retirada_devolucao],
    queryFn:()=>availableBookingTimes(slug,booking.servico_id,start,7,booking.retirada_devolucao),
    staleTime:0,
  })
  const rebooking=useQuery({
    queryKey:[userId,'rebooking-link',booking.id],
    queryFn:async()=>{
      const token=await result<string|null>(db.rpc('criar_link_reagendamento',{p_agendamento:booking.id}))
      if(!token) throw new Error('Rebooking link unavailable')
      return token
    },
    gcTime:0,
    staleTime:Infinity,
  })
  const dates=new Set<string>()
  const options=(query.data ?? []).filter(({inicio})=>{
    const date=day(new Date(inicio))
    if(new Date(inicio).getTime()===new Date(booking.inicio).getTime() || dates.has(date)) return false
    dates.add(date)
    return true
  }).slice(0,3)
  const url=new URL(`/${slug}/agendar`,location.origin)
  url.searchParams.set('servico',booking.plano_id ?? booking.servico_id)
  if(booking.retirada_devolucao) url.searchParams.set('transporte','retirada')
  url.searchParams.set('data',options.length ? day(new Date(options[0].inicio)) : start)
  if(rebooking.data) url.hash=new URLSearchParams({reagendar:rebooking.data}).toString()
  const suggested=options.map(({inicio})=>`• ${dateLabel(inicio)}`).join('\n')
  const choices=suggested ? `No momento, temos estas opções (horário de São Luís):\n${suggested}\n\n` : ''
  const message=`Olá, ${booking.cliente}! Sentimos muito, mas não conseguimos confirmar o horário solicitado para ${dateLabel(booking.inicio)}.\n\n${choices}Você pode consultar as vagas atualizadas, escolher outro horário e fazer uma nova solicitação pelo link:\n${url}\n\nSerá um prazer atender você!`

  return <Dialog open onOpenChange={open=>{if(!open) close()}}>
    <DialogContent className="w-[calc(100%-2rem)] max-w-lg overflow-y-auto max-h-[90dvh] rounded-2xl">
      <DialogTitle>Sugerir outro horário</DialogTitle>
      <DialogDescription>Revise a mensagem antes de enviá-la pelo WhatsApp.</DialogDescription>
      {query.isPending || rebooking.isPending ? <Skeleton/> : query.isError || rebooking.isError ?
        <button className="btn" onClick={()=>{if(query.isError) void query.refetch();if(rebooking.isError) void rebooking.refetch()}}>Tentar preparar mensagem novamente</button> :
        <>
          {!options.length && <p className="text-sm text-muted-foreground">Não há vagas no período consultado. O link permite escolher outras datas.</p>}
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl bg-muted p-3 text-sm">{message}</p>
          <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsapp(booking.telefone,message)}>Abrir mensagem no WhatsApp</a>
        </>}
    </DialogContent>
  </Dialog>
}
