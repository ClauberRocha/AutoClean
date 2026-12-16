import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarDays } from 'lucide-react'
import type { DateRange } from 'react-day-picker'
import { Calendar } from './ui/calendar'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog'

export function BookingPeriod({start,end,onChange}:{start:string;end:string;onChange:(start:string,end:string)=>void}) {
  const [open,setOpen]=useState(false)
  const [draft,setDraft]=useState<DateRange>()

  function openCalendar(next:boolean) {
    if(next) setDraft({from:parseISO(start),to:parseISO(end)})
    setOpen(next)
  }

  function applyCalendar() {
    if(!draft?.from) return
    onChange(format(draft.from,'yyyy-MM-dd'),format(draft.to ?? draft.from,'yyyy-MM-dd'))
    setOpen(false)
  }

  return <div className="flex flex-wrap items-end gap-3">
    <label className="label">Data inicial<input type="date" className="field" value={start}
      onChange={event=>{const value=event.target.value;if(value) onChange(value,end===start || end<value ? value : end)}}/></label>
    <label className="label">Data final<input type="date" className="field" min={start} value={end}
      onChange={event=>{const value=event.target.value;if(value>=start) onChange(start,value)}}/></label>
    <Dialog open={open} onOpenChange={openCalendar}>
      <DialogTrigger asChild><button type="button" className="btn secondary" aria-label="Abrir calendário"><CalendarDays size={20}/></button></DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl shadow-lg">
        <DialogTitle>Escolher período</DialogTitle>
        <DialogDescription>Selecione a primeira e a última data que deseja visualizar.</DialogDescription>
        <Calendar mode="range" locale={ptBR} defaultMonth={parseISO(start)} selected={draft} onSelect={setDraft}/>
        <button type="button" className="btn" disabled={!draft?.from} onClick={applyCalendar}>Aplicar período</button>
      </DialogContent>
    </Dialog>
  </div>
}
