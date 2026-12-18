import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays, endOfMonth, format, parseISO, startOfMonth, differenceInCalendarDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarDays } from 'lucide-react'
import { db, day, result } from '../data'
import { Calendar } from './ui/calendar'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog'

export function PublicBookingDate({slug,serviceId,transport,value,onChange,closedDays}:{
  closedDays:number[];slug:string;serviceId?:string;transport:boolean;value:string;onChange:(date:string)=>void
}) {
  const today=day()
  const first=parseISO(today)
  const last=addDays(first,90)
  const selected=value ? parseISO(value) : undefined
  const [open,setOpen]=useState(false)
  const [month,setMonth]=useState(()=>startOfMonth(selected ?? first))
  const start=month>first ? month : first
  const days=differenceInCalendarDays(endOfMonth(month),start)+1
  const startDate=format(start,'yyyy-MM-dd')
  const availability=useQuery({
    queryKey:['available-booking-days',slug,serviceId,startDate,days,transport],
    enabled:open && !!serviceId,
    queryFn:()=>result<{dia:string}[]>(db.rpc('dias_disponiveis',{p_slug:slug,p_servico:serviceId,p_data:startDate,p_dias:days,p_transporte:transport})),
    staleTime:0,refetchInterval:15000,
  })
  const availableDays=new Set(availability.data?.map(({dia})=>dia))

  return <div className="label">
    <span id="public-dia">Dia</span>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="field flex items-center gap-2 text-left disabled:opacity-60" disabled={!serviceId}
          aria-labelledby="public-dia public-dia-valor">
          <CalendarDays size={18} aria-hidden/><span id="public-dia-valor">{selected?format(selected,'dd/MM/yyyy'):'Escolha a data'}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
        <DialogTitle>Escolha uma data</DialogTitle>
        <DialogDescription>Dias fechados ou sem vagas ficam desativados.</DialogDescription>
        {availability.isPending && <p role="status" className="text-sm text-muted-foreground">Consultando datas…</p>}
        {availability.isError && <button type="button" className="btn secondary" onClick={()=>void availability.refetch()}>Recarregar datas</button>}
        {availability.isSuccess && !availableDays.size && <p role="status" className="text-sm text-muted-foreground">Não há vagas neste mês.</p>}
        <Calendar mode="single" locale={ptBR} month={month} onMonthChange={setMonth} startMonth={first} endMonth={last}
          showOutsideDays={false} selected={selected}
          disabled={date=>closedDays.includes(date.getDay()) || availability.isError || !availableDays.has(format(date,'yyyy-MM-dd'))}
          onSelect={date=>{if(date){onChange(format(date,'yyyy-MM-dd'));setOpen(false)}}}/>
      </DialogContent>
    </Dialog>
  </div>
}
