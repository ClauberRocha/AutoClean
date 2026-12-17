import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { dateLabel, hours, type Booking } from '../data'

export function ServiceTimes({booking}:{booking:Booking}) {
  if(!booking.entrada_real) return null
  const elapsed=booking.conclusao_real
    ? (new Date(booking.conclusao_real).getTime()-new Date(booking.entrada_real).getTime())/60000
    : undefined
  return <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-muted p-3 text-sm">
    <div><dt className="text-muted-foreground">Entrada para lavagem</dt><dd className="font-medium">{dateLabel(booking.entrada_real)}</dd></div>
    {booking.conclusao_real && <div><dt className="text-muted-foreground">Lavagem finalizada</dt><dd className="font-medium">{dateLabel(booking.conclusao_real)}</dd></div>}
    {elapsed!==undefined && <div><dt className="text-muted-foreground">Tempo no processo</dt><dd className="font-medium">{hours(elapsed)} h</dd></div>}
  </dl>
}

export function ServiceCompletion({booking,busy,close,confirm}:{
  booking:Booking;busy:boolean;close:()=>void;confirm:(entry:string|null)=>void
}) {
  const [entry,setEntry]=useState('')
  const now=new Date()
  const saoLuisNow=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(now).replace(' ','T')

  return <Dialog open onOpenChange={open=>{if(!open && !busy) close()}}>
    <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
      <DialogTitle>A lavagem foi concluída?</DialogTitle>
      <DialogDescription>Confirme somente se o serviço de {booking.cliente} já terminou. O sistema registrará o horário atual como término.</DialogDescription>
      <form className="space-y-4" onSubmit={event=>{event.preventDefault();if(!busy) confirm(booking.entrada_real?null:new Date(`${entry}:00-03:00`).toISOString())}}>
        {booking.entrada_real
          ? <p className="text-sm">Entrada registrada em {dateLabel(booking.entrada_real)}.</p>
          : <label className="label">Data e hora reais da entrada em São Luís
            <input type="datetime-local" className="field" required max={saoLuisNow} value={entry} onChange={event=>setEntry(event.target.value)}/>
          </label>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn secondary" disabled={busy} onClick={close}>Voltar</button>
          <button type="submit" className="btn" disabled={busy || (!booking.entrada_real && !entry)}>Sim, concluir lavagem</button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}

