import { ChevronDown } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { db, result, day, bookingTime } from '../data'
import { days, fits, type Hours } from '../hours'

export const readHours=(id:string)=>result<Hours[]>(db.from('horarios_funcionamento')
  .select('dia_semana,aberto,abre_1,fecha_1,abre_2,fecha_2').eq('user_id',id).order('dia_semana'))

async function countOutside(id:string,rows:Hours[]){
  const now=new Date().toISOString()
  let count=0
  for(let offset=0;;offset+=500){
    const bookings=await result<{reserva_inicio:string;reserva_fim:string}[]>(db.from('agendamentos')
      .select('reserva_inicio,reserva_fim').eq('user_id',id).neq('status','cancelado')
      .gt('inicio',now).order('inicio').order('id').range(offset,offset+499))
    for(const b of bookings){
      const start=new Date(b.reserva_inicio)
      const duration=(Date.parse(b.reserva_fim)-start.getTime())/60000
      if(!fits(rows,day(start),bookingTime(b.reserva_inicio),duration)) count++
    }
    if(bookings.length<500) return count
  }
}

export function HoursSettings({id}:{id:string}){
  const cache=useQueryClient()
  const query=useQuery({queryKey:[id,'hours'],queryFn:()=>readHours(id)})
  const [draft,setDraft]=useState<Hours[]>()
  const [source,setSource]=useState(1)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  if(!query.data) return <section className="card"><h2>Horário de atendimento</h2>
    {query.isError?<button className="btn secondary" onClick={()=>void query.refetch()}>Recarregar horários</button>:'Carregando…'}</section>
  const rows=draft??days.map((_,i)=>query.data.find(r=>r.dia_semana===i)??{
    dia_semana:i,aberto:false,abre_1:null,fecha_1:null,abre_2:null,fecha_2:null})
  const open=rows.filter(r=>r.aberto)
  const from=open.find(r=>r.dia_semana===source)??open[0]
  function change(next:Hours[]){setDraft(next);setNotice('')}
  function edit(i:number,patch:Partial<Hours>){
    change(rows.map(r=>r.dia_semana===i?{...r,...patch}:r))
    setSource(i)
  }
  async function save(e:FormEvent){
    e.preventDefault()
    const payload=rows.map(r=>({...r,user_id:id,...(!r.aberto?{abre_1:null,fecha_1:null,abre_2:null,fecha_2:null}:{})}))
    for(const r of payload){
      if(!r.aberto) continue
      if(!r.abre_1 || !r.fecha_1 || r.abre_1.slice(0,5)>=r.fecha_1.slice(0,5) ||
        (r.abre_2!==null && (!r.abre_2 || !r.fecha_2 || r.abre_2.slice(0,5)<r.fecha_1.slice(0,5) || r.fecha_2.slice(0,5)<=r.abre_2.slice(0,5)))){
        toast.error(days[r.dia_semana]+': confira a ordem dos horários e evite sobreposição.')
        return
      }
    }
    setBusy(true)
    setNotice('')
    try{
      await result(db.from('horarios_funcionamento').upsert(payload,{onConflict:'user_id,dia_semana'}))
      cache.setQueryData([id,'hours'],payload)
      setDraft(undefined)
      for(const key of ['public-hours','availability','available-booking-days']) void cache.invalidateQueries({queryKey:[key]})
      try{
        const n=await countOutside(id,payload)
        setNotice('Horários salvos. Agendamentos futuros fora do expediente: '+n+'. Nenhum foi cancelado.')
      }catch{setNotice('Horários salvos. Não foi possível contar os agendamentos. Nenhum foi cancelado.')}
    }catch{toast.error('Não foi possível salvar os horários. Tente novamente.')}
    finally{setBusy(false)}
  }
  return <details className="card group">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
      Horário de atendimento
      <ChevronDown aria-hidden className="transition-transform group-open:rotate-180"/>
    </summary>
    <form className="mt-4 space-y-4" onSubmit={save}>
    <fieldset disabled={busy} className="min-w-0 divide-y divide-border">
      {rows.map((r,i)=><div key={i} className="grid gap-3 py-4 md:grid-cols-[9rem_1fr]">
        <div><strong>{days[i]}</strong>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" role="switch" aria-label={days[i]} className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-muted-foreground p-0.5 checked:bg-primary before:block before:h-4 before:w-4 before:rounded-full before:bg-white checked:before:translate-x-4" checked={r.aberto} onChange={e=>edit(i,{aberto:e.target.checked})}/>
            {r.aberto?'Aberto':'Fechado'}
          </label>
        </div>
        {r.aberto && <div className="space-y-2">
          {([1,2] as const).map(p=>p===2 && r.abre_2===null?null:
            <div key={p} className="grid grid-cols-2 gap-2">
              {(['abre','fecha'] as const).map(k=>{
                const field=`${k}_${p}` as const
                const label=p+'º · '+(k==='abre'?'Abre':'Fecha')
                return <label key={k} className="label min-w-0">{label}
                  <input type="time" className="field min-w-0" required aria-label={days[i]+' '+label}
                    value={r[field]?.slice(0,5)??''} onChange={e=>edit(i,{[field]:e.target.value})}/>
                </label>
              })}
            </div>)}
          <button type="button" className="text-sm font-medium text-primary" onClick={()=>edit(i,r.abre_2===null?{abre_2:'',fecha_2:''}:{abre_2:null,fecha_2:null})}>
            {r.abre_2===null?'+ Adicionar segundo período':'Remover segundo período'}
          </button>
        </div>}
      </div>)}
      {from && <div className="flex flex-wrap items-end gap-2 py-4">
        <label className="label">Copiar de<select className="field" value={from.dia_semana} onChange={e=>setSource(Number(e.target.value))}>
          {open.map(r=><option key={r.dia_semana} value={r.dia_semana}>{days[r.dia_semana]}</option>)}
        </select></label>
        <button type="button" className="btn secondary" onClick={()=>change(rows.map(r=>r.aberto?{...from,dia_semana:r.dia_semana}:r))}>Copiar para todos os dias abertos</button>
      </div>}
    </fieldset>
    <button className="btn" disabled={busy}>{busy?'Salvando…':'Salvar horários'}</button>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    </form>
  </details>
}
