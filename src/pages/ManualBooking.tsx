import { fits } from '../hours'
import { readHours } from '../components/HoursSettings'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { db, result, day, bookingTime, formatBrazilianPhone } from '../data'
import { useSession } from '../session'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { toast } from 'sonner'

export type MonthlyVisit={
  id:string;cliente:string;telefone:string
  model:{placa_veiculo:string|null;modelo_veiculo:string|null;servico_id:string;bairro_id:string;
    retirada_devolucao:boolean;servicos:{nome:string;minutos:number};bairros:{nome:string}}
}

export function ManualBooking({open,close,visit}:{open:boolean;close:()=>void;visit?:MonthlyVisit}) {
  const id=useSession()!.user.id
  const cache=useQueryClient()
  const [name,setName]=useState(visit?.cliente??'')
  const [phone,setPhone]=useState(formatBrazilianPhone(visit?.telefone??''))
  const [plate,setPlate]=useState(visit?.model.placa_veiculo??'')
  const [model,setModel]=useState(visit?.model.modelo_veiculo??'')
  const [service,setService]=useState(visit?.model.servico_id??'')
  const [area,setArea]=useState(visit?.model.bairro_id??'')
  const [date,setDate]=useState(day())
  const [time,setTime]=useState('08:00')
  const [busy,setBusy]=useState(false)
  const services=useQuery({queryKey:[id,'servicos'],queryFn:()=>result<{id:string;nome:string;preco:number;minutos:number}[]>(db.from('servicos').select('id,nome,preco,minutos').eq('user_id',id).eq('ativo',true).order('nome'))})
  const areas=useQuery({queryKey:[id,'bairros'],queryFn:()=>result<{id:string;nome:string}[]>(db.from('bairros').select('id,nome').eq('user_id',id).eq('ativo',true).order('nome'))})
  const hours=useQuery({queryKey:[id,'hours'],queryFn:()=>readHours(id),enabled:open})
  const item=visit?{...visit.model.servicos,id:visit.model.servico_id,preco:0}:services.data?.find(row=>row.id===service)
  const duration=item?.minutos
  function inside(rows:Awaited<ReturnType<typeof readHours>>,minutes:number){
    if(!visit?.model.retirada_devolucao) return fits(rows,date,time,minutes)
    const pickup=new Date(Date.parse(date+'T'+time+':00-03:00')-1800000)
    return day(pickup)===date && fits(rows,date,bookingTime(pickup.toISOString()),minutes+60)
  }
  const outside=hours.data && duration && date && time && !inside(hours.data,duration)
  async function submit(event:React.FormEvent){event.preventDefault();if(!item)return;const normalizedPlate=plate.toUpperCase().replace(/[^A-Z0-9]/g,'');if(!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normalizedPlate)){toast.error('Informe uma placa válida no formato ABC1D23 ou ABC1234.');return}setBusy(true);try{const start=new Date(`${date}T${time}:00-03:00`);if(start.getTime()<Date.now()){toast.error('Escolha um horário a partir do momento atual.');return}
    const latest=await hours.refetch()
    if(latest.isError || !latest.data){
      if(!window.confirm('Não foi possível verificar o expediente. Criar o atendimento mesmo assim?'))return
    }else if(!inside(latest.data,item.minutos) &&
      !window.confirm('Atendimento fora do horário de funcionamento. Deseja criar mesmo assim?'))return
    if(visit){
      await result(db.rpc('resolver_pendencia_mensal',{p_id:visit.id,p_acao:'agendar',
        p_inicio:start.toISOString(),p_placa:normalizedPlate,p_modelo:model}))
      await Promise.all(['agenda','assinaturas','financeiro'].map(key=>cache.invalidateQueries({queryKey:[id,key]})))
      toast.success('Lavagem agendada e pendência encerrada.')
      close()
      return
    }
    const end=new Date(start.getTime()+item.minutos*60000);await result(db.from('agendamentos').insert({user_id:id,servico_id:item.id,bairro_id:area,cliente:name.trim(),telefone:phone.replace(/\D/g,''),endereco:'Atendimento presencial',placa_veiculo:normalizedPlate,modelo_veiculo:model.toUpperCase(),inicio:start.toISOString(),fim:end.toISOString(),reserva_inicio:start.toISOString(),reserva_fim:end.toISOString(),retirada_devolucao:false,status:'confirmado',valor:item.preco,aceita_confirmacao_whatsapp:false,aceita_conclusao_whatsapp:false}));await cache.invalidateQueries({queryKey:[id,'agenda']});close();setName('');setPhone('');setPlate('');setModel('')}catch(error){const api=error as {code?:string;message?:string};if(api.code==='22023' && api.message){toast.error(api.message);return}if(visit){toast.error(api.code==='23P01'?'Horário sem vaga. Escolha outro.':'Não foi possível agendar. Confira os dados e a pendência.');void cache.invalidateQueries({queryKey:[id,'agenda']});return}toast.error('Não foi possível criar o atendimento. Verifique os dados e o horário informado.')}finally{setBusy(false)}}
  return <Dialog open={open} onOpenChange={value=>{if(!value)close()}}><DialogContent className="w-[calc(100%-2rem)] max-w-2xl rounded-2xl"><DialogTitle>{visit?'Agendar lavagem do plano':'Novo atendimento manual'}</DialogTitle><form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}><label className="label">Nome do cliente<input className="field" required readOnly={!!visit} value={name} onChange={e=>setName(e.target.value)}/></label><label className="label">WhatsApp<input className="field" required readOnly={!!visit} inputMode="tel" placeholder="(XX) XXXXX-XXXX" value={phone} onChange={e=>setPhone(formatBrazilianPhone(e.target.value))}/></label><label className="label">Placa<input className="field" required value={plate} onChange={e=>setPlate(e.target.value)}/></label><label className="label">Marca/modelo<input className="field" value={model} onChange={e=>setModel(e.target.value)}/></label>{visit?<>
      <label className="label">Serviço<input className="field" readOnly value={visit.model.servicos.nome}/></label>
      <label className="label">Bairro<input className="field" readOnly value={visit.model.bairros.nome}/></label>
      {visit.model.retirada_devolucao && <p className="sm:col-span-2">Inclui 30 minutos para retirada e 30 para devolução.</p>}
    </>:<><label className="label">Serviço<select className="field" required value={service} onChange={e=>setService(e.target.value)}><option value="">Selecione</option>{services.data?.map(item=><option key={item.id} value={item.id}>{item.nome} · R$ {item.preco}</option>)}</select></label><label className="label">Bairro<select className="field" required value={area} onChange={e=>setArea(e.target.value)}><option value="">Selecione</option>{areas.data?.map(item=><option key={item.id} value={item.id}>{item.nome}</option>)}</select></label></>}<label className="label">Data<input className="field" type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label className="label">Horário<input type="time" className="field" required value={time} onChange={e=>setTime(e.target.value)}/></label>
    {outside && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950 sm:col-span-2">Este atendimento fica fora do horário de funcionamento. Você poderá confirmar uma exceção.</p>}<div className="flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn secondary" onClick={close}>Cancelar</button><button className="btn" disabled={busy}>{visit?'Agendar':'Criar atendimento confirmado'}</button></div></form></DialogContent></Dialog>
}
