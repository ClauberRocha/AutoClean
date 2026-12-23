import { scheduleLabel, weekday, type Hours } from '../hours'
import { useState } from 'react'
import { useLocation, useParams, useSearchParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { brandThemeStyle, db, result, money, hours, digits, day, bookingTime, availableBookingTimes, formatBrazilianPhone, whatsapp, type Catalog } from '../data'
import { Brand, Empty, Page, Skeleton } from '../ui'
import { documentCharacters, documentPattern, formatCustomerDocument } from '../customerDocument'
import { PublicBookingDate } from '../components/PublicBookingDate'
import { loadReceiptLogo } from '../receiptLogo'
import type { BookingReceipt } from '../../supabase/functions/whatsapp-receipt/receipt'

const schema = z.object({
  placa:z.string().regex(/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/, 'Informe uma placa válida, como ABC1D23 ou ABC1234.'),
  documento:z.string().refine(value=>documentPattern.test(documentCharacters(value)), 'Informe um CPF ou CNPJ completo.'),
  modeloVeiculo:z.string().trim().max(80).refine(value=>!value || value.length>=2,'Informe a marca e o modelo ou deixe o campo em branco.'),
  cliente:z.string().trim().min(2).max(100), telefone:z.string().refine(v=>/^\d{10,11}$|^55\d{10,11}$/.test(digits(v))),
  endereco:z.string().trim().min(5).max(240), bairro:z.string().uuid(), escolha:z.string().min(1),
  data:z.string().date(), hora:z.string().regex(/^\d{2}:\d{2}$/),
  modalidade:z.enum(['estabelecimento','retirada']), mesmoEndereco:z.boolean(), enderecoDevolucao:z.string().trim().max(240),
}).refine(value=>value.modalidade!=='retirada' || value.mesmoEndereco || value.enderecoDevolucao.length>=5,
  {path:['enderecoDevolucao'],message:'Informe o endereço completo da devolução.'})
type Values=z.infer<typeof schema>
type RebookingDetails=Pick<Values,'cliente'|'telefone'|'bairro'|'endereco'> & {placa?:string|null;modeloVeiculo?:string|null}

export default function Public() {
  const {slug}=useParams()
  const {hash}=useLocation()
  const [params]=useSearchParams()
  const query=useQuery({queryKey:['public',slug],queryFn:()=>result<Catalog|null>(db.rpc('catalogo_publico',{p_slug:slug}))})
  const token=new URLSearchParams(hash.slice(1)).get('reagendar')
  const validToken=z.string().uuid().safeParse(token).success
  const rebooking=useQuery({
    queryKey:['rebooking-details',slug,token],
    enabled:!!slug && validToken,
    queryFn:()=>result<RebookingDetails|null>(db.rpc('dados_reagendamento',{p_slug:slug,p_token:token})),
    gcTime:0,
    staleTime:Infinity,
  })
  if(query.isPending || (validToken && rebooking.isPending)) return <Skeleton/>
  if(query.isError || !query.data || !slug) return <Page title="Catálogo indisponível"><main className="shell py-10"><Brand/><Empty title="Catálogo indisponível" text="Confira o endereço fornecido pelo lava-jato."><Link className="btn" to="/">Ir para o início</Link></Empty></main></Page>
  return <BookingForm key={`${slug}:${params}:${token ?? ''}`} slug={slug} params={params} catalog={query.data} refresh={query.refetch}
    prefill={rebooking.data ?? undefined} prefillUnavailable={token!==null && !rebooking.data}/>
}

function BookingForm({slug,params,catalog,refresh,prefill,prefillUnavailable}:{
  slug:string;params:URLSearchParams;catalog:Catalog;refresh:()=>unknown;prefill?:RebookingDetails;prefillUnavailable:boolean
}) {
  const requestedDate=params.get('data') ?? ''
  const requestedArea=prefill?.bairro ?? params.get('bairro')
  const {register,control,watch,setValue,handleSubmit,reset,formState:{errors,isSubmitting}}=useForm<Values>({
    resolver:zodResolver(schema),
    defaultValues:{...prefill,placa:prefill?.placa ?? '',documento:'',modeloVeiculo:prefill?.modeloVeiculo ?? '',telefone:formatBrazilianPhone(prefill?.telefone ?? ''),escolha:params.get('servico') ?? '',bairro:catalog.bairros.some(area=>area.id===requestedArea)?requestedArea ?? '':'',
      data:z.string().date().safeParse(requestedDate).success && requestedDate>=day()?requestedDate:day(),hora:'',
      modalidade:params.get('transporte')==='retirada'?'retirada':'estabelecimento',
      mesmoEndereco:true,enderecoDevolucao:''},
  })
  const choice=watch('escolha')
  const date=watch('data')
  const transport=watch('modalidade')==='retirada'
  const selectedPlan=catalog.planos.find(plan=>plan.id===choice)
  const sameAddress=watch('mesmoEndereco')
  const selectedService=catalog.servicos.find(s=>s.id===(catalog.planos.find(p=>p.id===choice)?.servico_id ?? choice))
  const schedule=useQuery({
    queryKey:['public-hours',slug],
    queryFn:()=>result<Hours[]>(db.functions.invoke('horarios-publicos',{body:{slug}})),
    refetchInterval:30000,
  })
  const closedDays=schedule.data ? Array.from({length:7},(_,i)=>i)
    .filter(i=>!schedule.data.some(r=>r.dia_semana===i && r.aberto)) : []
  const closed=closedDays.includes(weekday(date))
  const availability=useQuery({
    queryKey:['availability',slug,selectedService?.id,date,transport],
    enabled:!closed && !!selectedService && z.string().date().safeParse(date).success,
    queryFn:()=>availableBookingTimes(slug,selectedService!.id,date,1,transport),
    staleTime:0,refetchInterval:15000,
  })
  const availableTimes=new Set(availability.data?.map(({inicio})=>bookingTime(inicio)))
  const selectedTime=watch('hora')
  const [receipt,setReceipt]=useState<BookingReceipt>()
  const [delivery,setDelivery]=useState<'none'|'sending'|'submitted'|'unavailable'>('none')
  const [downloading,setDownloading]=useState(false)
  async function submit(value:Values) {
    const plan=catalog.planos.find(p=>p.id===value.escolha)
    const service=catalog.servicos.find(s=>s.id===(plan?.servico_id ?? value.escolha))
    const slot=availability.data?.find(s=>bookingTime(s.inicio)===value.hora)
    if(closed){toast.error('Estabelecimento fechado');return}
    if(!service || !slot){toast.error('Escolha um horário disponível.');return}
    try {
      const time=new Date(slot.inicio)
      if(time<=new Date()) {toast.error('Escolha uma data e um horário futuros.');return}
      const pickup=value.modalidade==='retirada'
      const booked=await result<BookingReceipt>(db.rpc('solicitar_lavagem_com_comprovante',{p_slug:slug,p_servico:service.id,p_bairro:value.bairro,p_plano:plan?.id??null,p_cliente:value.cliente,p_telefone:digits(value.telefone),p_endereco:value.endereco,p_inicio:time.toISOString(),p_whatsapp:!!catalog.whatsapp,p_confirmacao_whatsapp:!!catalog.whatsapp,
        p_transporte:pickup,p_endereco_devolucao:pickup && !value.mesmoEndereco?value.enderecoDevolucao:null,p_placa:value.placa,p_modelo_veiculo:value.modeloVeiculo,p_conclusao_whatsapp:!!catalog.whatsapp,p_documento:documentCharacters(value.documento)}))
      const fim=new Date(time.getTime()+service.minutos*60000)
      const receipt={...booked,documento:value.documento,telefone:formatBrazilianPhone(value.telefone),bairro:catalog.bairros.find(item=>item.id===value.bairro)?.nome,endereco:value.endereco,retirada_endereco:pickup?value.endereco:null,devolucao_endereco:pickup?(value.mesmoEndereco?value.endereco:value.enderecoDevolucao):null,retirada_horario:pickup?new Date(time.getTime()-30*60000).toISOString():null,execucao_fim:fim.toISOString(),devolucao_horario:pickup?new Date(fim.getTime()+30*60000).toISOString():null}
      reset()
      setReceipt(receipt)
      toast.success('Pedido enviado ao lava-jato.')
      if(!catalog.whatsapp) return
      setDelivery('sending')
      void db.functions.invoke<{status:string}>('whatsapp-receipt',{body:{id:booked.id}})
        .then(({data,error})=>setDelivery(!error && data?.status==='submitted'?'submitted':'unavailable'))
        .catch(()=>setDelivery('unavailable'))
    } catch (error) {
      const apiError=error as {code?:string;message?:string;hint?:string}
      if(apiError.hint==='ACESSO_INATIVO'){
        toast.error('Este estabelecimento não está recebendo pedidos no momento.')
      } else if(apiError.hint==='FECHADO' || apiError.hint==='FORA_HORARIO'){
        setValue('hora','')
        void schedule.refetch()
        void availability.refetch()
        toast.error(apiError.hint==='FECHADO'?'Estabelecimento fechado. Escolha outro dia.':'O serviço e o transporte, se solicitado, precisam caber no mesmo período de atendimento. Escolha outro horário.')
      } else if (apiError.hint==='SEM_VAGA') {
        setValue('hora','')
        void availability.refetch()
        toast.error('Esse horário acabou de ficar indisponível. Escolha outro horário.')
      } else if (apiError.hint==='PEDIDO_PENDENTE' || (apiError.code==='23505' && /agenda_pendente_(telefone|documento)_unique/.test(apiError.message??''))) {
        toast.error('Você já possui um pedido aguardando confirmação neste estabelecimento.')
      } else if (apiError.hint==='CLIENTE_JA_AGENDADO') {
        toast.error('Você já possui um agendamento para este período neste estabelecimento.')
      } else if (apiError.code==='23P01') {
        setValue('hora','')
        void availability.refetch()
        toast.error('Esse horário não está disponível. Escolha outro horário.')
      } else if (apiError.code==='22023' || apiError.code==='23514') {
        toast.error('Não foi possível concluir o pedido. Verifique os dados informados e tente novamente.')
      } else toast.error('Não foi possível concluir o pedido agora. Tente novamente em instantes.')
    }
  }
  async function downloadReceipt(booked:BookingReceipt) {
    setDownloading(true)
    try {
      const {createBookingReceipt}=await import('../../supabase/functions/whatsapp-receipt/receipt')
      const bytes=await createBookingReceipt(booked,await loadReceiptLogo(catalog.logo_url))
      const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}))
      const link=document.createElement('a')
      link.href=url
      const safe=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
      const datePart=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(booked.inicio))
      const timePart=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(booked.inicio)).replace(':','')
      link.download=`${safe(catalog.nome)}_agendamento_${datePart}_${timePart}_${booked.placa_veiculo||'sem-placa'}.pdf`
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    } catch { toast.error('Não foi possível gerar o comprovante. Tente novamente.') }
    finally { setDownloading(false) }
  }
  return <Page title={`Agendar em ${catalog.nome}`}><main style={brandThemeStyle(catalog.cor)} className="shell max-w-3xl space-y-5 py-8"><Brand/><section className="card space-y-3 border-t-4" style={{borderTopColor:catalog.cor}}>
    {catalog.logo_url && <img src={catalog.logo_url} alt="" loading="lazy" className="size-16 rounded-xl object-cover"/>}
    <h1 className="heading">{catalog.nome}</h1><p className="text-muted-foreground">São Luís, MA · {schedule.data?scheduleLabel(schedule.data):schedule.isError?'Horário de atendimento indisponível':'Consultando expediente…'}</p>
  </section>
  {receipt ? <Empty title={receipt.confirmado?'Agendamento confirmado':'Pedido recebido'} text={receipt.confirmado?'Seu agendamento foi confirmado pelo estabelecimento.':'Seu pedido está aguardando aprovação do estabelecimento.'}>
    <p role="status" className="text-sm text-muted-foreground">
      {delivery==='sending'?'Enviando o comprovante pelo WhatsApp…':delivery==='submitted'?'Comprovante encaminhado ao WhatsApp.':''}
    </p>
    <div className="flex flex-wrap justify-center gap-2">
      <button className="btn" disabled={downloading} onClick={()=>void downloadReceipt(receipt)}>Baixar comprovante em PDF</button>
      <button className="btn secondary" disabled={delivery==='sending'} onClick={()=>{setReceipt(undefined);setDelivery('none')}}>Fazer outro pedido</button>
    </div>
  </Empty> :
  !catalog.servicos.length || !catalog.bairros.length ? <Empty title="Agenda indisponível" text="O lava-jato ainda está preparando o catálogo."><button className="btn" onClick={()=>void refresh()}>Atualizar catálogo</button></Empty> :
   <><form className="card grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(submit)}>
    {prefill && <p className="text-sm text-muted-foreground sm:col-span-2">Preenchemos os dados do pedido anterior. Revise-os e escolha um novo horário.</p>}
    {prefillUnavailable && <p role="status" className="text-sm text-muted-foreground sm:col-span-2">O link de reagendamento está indisponível ou expirou. Você pode preencher os dados para solicitar outro horário.</p>}
    <label className="label sm:col-span-2"><span id="public-escolha">{catalog.planos.length?'Lavagem ou plano':'Lavagem'}</span><select aria-labelledby="public-escolha" className="field" required {...register('escolha',{onChange:()=>setValue('hora','')})}><option value="">Selecione</option><optgroup label="Lavagens avulsas">{catalog.servicos.map(s=><option key={s.id} value={s.id}>{s.nome} · {money(s.preco)} · {hours(s.minutos)} h</option>)}</optgroup>{!!catalog.planos.length && <optgroup label="Planos mensais">{catalog.planos.map(p=><option key={p.id} value={p.id}>{p.nome} · {money(p.preco)}/mês · {p.lavagens} lavagens</option>)}</optgroup>}</select></label>
    {selectedPlan && <aside className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm sm:col-span-2">
      <strong className="block text-base">{selectedPlan.nome} · {money(selectedPlan.preco)}/mês</strong>
      <p className="mt-1 text-muted-foreground">{selectedPlan.lavagens} lavagens de {catalog.servicos.find(service=>service.id===selectedPlan.servico_id)?.nome ?? 'serviço selecionado'} por ciclo.</p>
      <p className="mt-2">Ao solicitar, o horário escolhido será a primeira lavagem do plano. Após a confirmação pelo estabelecimento, as demais lavagens serão organizadas na assinatura mensal.</p>
    </aside>}
    {selectedService?.descricao && <p className="whitespace-pre-wrap break-words rounded-xl bg-muted p-3 text-sm sm:col-span-2">{selectedService.descricao}</p>}
    {selectedService && selectedService.minutos>600 && <p className="text-sm text-muted-foreground sm:col-span-2">Este serviço dura {hours(selectedService.minutos)} h corridas e pode terminar em outro dia.</p>}
    <fieldset className="grid min-w-0 gap-2 sm:col-span-2">
      <legend className="label mb-2">Como deseja levar o veículo?</legend>
      <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
        <input className="mt-1 accent-primary" type="radio" value="estabelecimento" {...register('modalidade',{onChange:()=>setValue('hora','')})}/>
        <span><strong className="block">Levo o veículo ao estabelecimento</strong><span className="text-muted-foreground">Você leva o veículo no horário escolhido e retira após a conclusão do serviço.</span></span>
      </label>
      <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
        <input className="mt-1 accent-primary" type="radio" value="retirada" {...register('modalidade',{onChange:()=>setValue('hora','')})}/>
        <span><strong className="block">Quero retirada e devolução</strong><span className="text-muted-foreground">A equipe busca o veículo no endereço informado e o devolve após o serviço. O estabelecimento confirma a cobertura, os horários e eventual taxa.</span></span>
      </label>
    </fieldset>
    <div className="label">
      <label htmlFor="vehicle-plate">Placa do veículo</label>
      <Controller name="placa" control={control} render={({field})=><input {...field} id="vehicle-plate" required className="field"
        autoCapitalize="characters" spellCheck={false} placeholder="ABC1D23" aria-invalid={!!errors.placa}
        aria-describedby={errors.placa?'vehicle-plate-error':undefined}
        onChange={event=>field.onChange(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,7))}/>}/>
      {errors.placa && <span id="vehicle-plate-error" className="text-destructive">{errors.placa.message}</span>}
    </div>
    <div className="label">
      <label htmlFor="vehicle-model">Marca e modelo do veículo</label>
      <Controller name="modeloVeiculo" control={control} render={({field})=><input {...field} id="vehicle-model" className="field"
        autoCapitalize="characters" maxLength={80} placeholder="Ex.: TOYOTA COROLLA" aria-invalid={!!errors.modeloVeiculo}
        aria-describedby={errors.modeloVeiculo?'vehicle-model-error':undefined}
        onChange={event=>field.onChange(event.target.value.toLocaleUpperCase('pt-BR'))}/>}/>
      {errors.modeloVeiculo && <span id="vehicle-model-error" className="text-destructive">{errors.modeloVeiculo.message}</span>}
    </div>
    <div className="label">
      <label htmlFor="booking-document">CPF/CNPJ</label>
      <Controller name="documento" control={control} render={({field})=><input {...field} id="booking-document" required className="field"
        autoCapitalize="characters" spellCheck={false} placeholder="000.000.000-00" aria-invalid={!!errors.documento}
        aria-describedby={errors.documento?'booking-document-error':undefined}
        onChange={event=>field.onChange(formatCustomerDocument(event.target.value))}/>}/>
      {errors.documento && <span id="booking-document-error" className="text-destructive">{errors.documento.message}</span>}
    </div>
    <label className="label">Seu nome<input required className="field" {...register('cliente')}/></label>
    <label className="label">WhatsApp<Controller name="telefone" control={control} render={({field})=>
      <input {...field} required className="field" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(XX) XXXXX-XXXX"
        onChange={event=>field.onChange(formatBrazilianPhone(event.target.value))}/>
    }/></label>
    <label className="label"><span id="public-bairro">Bairro</span><select aria-labelledby="public-bairro" required className="field" {...register('bairro')}><option value="">Selecione</option>{catalog.bairros.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
    <label className="label">{transport?'Endereço de retirada':'Endereço'}<input required className="field" {...register('endereco')}/></label>
    {transport && <>
      <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 accent-primary" {...register('mesmoEndereco')}/>Devolver no mesmo endereço da retirada.</label>
      {!sameAddress && <label className="label sm:col-span-2">Endereço de devolução<input required className="field" {...register('enderecoDevolucao')}/><span className="text-destructive">{errors.enderecoDevolucao?.message}</span></label>}
    </>}
    <PublicBookingDate closedDays={closedDays} slug={slug} serviceId={selectedService?.id} transport={transport} value={date} onChange={value=>{setValue('data',value);setValue('hora','')}}/>
    <label className="label"><span id="public-horario">Horário em São Luís</span>
      <select aria-labelledby="public-horario" className="field" required disabled={closed || !availability.data?.length || availability.isError} {...register('hora')}>
        <option value="">{closed?'Estabelecimento fechado':!selectedService || !date?'Escolha o serviço e o dia':availability.isPending?'Consultando horários…':availability.isError?'Horários indisponíveis':availability.data.length?'Selecione':'Sem vagas nesse dia'}</option>
        {availability.isSuccess && Array.from(availableTimes).map(time=><option key={time} value={time}>{time}</option>)}
      </select>
    </label>
    {closed && <p role="status" className="sm:col-span-2">Estabelecimento fechado</p>}
    {transport && <p className="text-sm text-muted-foreground sm:col-span-2">Escolha o horário de início do serviço. A agenda prevê 30 min antes para retirada e 30 min após o serviço para devolução.</p>}
    {availability.isError && <button type="button" className="btn secondary sm:col-span-2" onClick={()=>void availability.refetch()}>Recarregar horários</button>}
    {Object.keys(errors).length>0 && <p role="alert" className="text-destructive sm:col-span-2">Confira os campos. Informe um telefone com DDD e o endereço completo.</p>}
    {catalog.whatsapp && <>
    <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 accent-primary" checked disabled/>Receber o comprovante em PDF no WhatsApp informado.</label>
    <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 accent-primary" checked disabled/>Receber a confirmação do horário no WhatsApp informado.</label>
    <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 accent-primary" checked disabled/>Receber um aviso quando o serviço for concluído no WhatsApp informado.</label>
    </>}
    <p className="text-sm text-muted-foreground sm:col-span-2">O pedido aguarda confirmação.{!!catalog.planos.length && ' Ao escolher um plano mensal, o horário informa a primeira lavagem do ciclo.'} Consulte a <Link className="underline" to="/privacidade">política de privacidade</Link>.</p>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 sm:col-span-2"><p className="text-sm">Não encontrou um agendamento satisfatório?</p><a className="btn bg-green-600 text-white" target="_blank" rel="noopener noreferrer" href={catalog.telefone ? whatsapp(catalog.telefone,`Olá, ${catalog.nome}! Preciso de ajuda com um agendamento.`) : `https://wa.me/?text=${encodeURIComponent(`Olá, ${catalog.nome}! Preciso de ajuda com um agendamento.`)}`}>Fale conosco pelo WhatsApp</a></div><button className="btn sm:col-span-2" disabled={closed || isSubmitting || !availableTimes.has(selectedTime) || availability.isError}>Solicitar agendamento</button>
  </form></>}</main></Page>
}
