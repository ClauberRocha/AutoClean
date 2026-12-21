import { useFeatures } from '../session'
import { BookingStatus } from '../components/BookingStatus'
import { BusinessLogo } from '../components/BusinessLogo'
import { Card } from '../components/ui/card'
import { BookingPeriod } from '../components/BookingPeriod'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CircleCheck, Clock } from 'lucide-react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from 'sonner'
import { confirmationLink, db, day, dateLabel, result, type Booking, type Business } from '../data'
import { useSession } from '../session'
import { Empty, Page, Skeleton } from '../ui'
import { BookingAlternatives } from './BookingAlternatives'
import { ServiceCompletion } from './ServiceCompletion'
import { BookingDetails } from './BookingDetails'
import { AgendaTable } from './AgendaTable'
import { PaymentDrawer } from './PaymentDrawer'
import { ManualBooking, type MonthlyVisit } from './ManualBooking'
import { chargeKey, loadCharge } from '../payments'

const columns='id,inicio_original,cliente,cliente_documento,placa_veiculo,modelo_veiculo,telefone,endereco,inicio,fim,reserva_inicio,reserva_fim,retirada_devolucao,endereco_devolucao,status,valor,servico_id,bairro_id,plano_id,lavador_id,confirmacao_origem,confirmado_em,aceita_confirmacao_whatsapp,aceita_conclusao_whatsapp,conclusao_whatsapp_enviada_em,entrada_real,conclusao_real,servicos!inner(nome,minutos),bairros!inner(nome),cobrancas(status)'
function useBookings(date:string,days=1) {
  const id=useSession()!.user.id
  const start=new Date(`${date}T00:00:00-03:00`)
  const end=new Date(start.getTime()+days*86400000)
  return useQuery({queryKey:[id,'agenda',date,days],refetchInterval:15000,queryFn:async({signal})=>{
    const rows:Booking[]=[]
    const size=500
    for(let offset=0;;offset+=size) {
      const page=await result<Booking[]>(db.from('agendamentos').select(columns)
        .gte('inicio',start.toISOString()).lt('inicio',end.toISOString()).order('inicio').order('id')
        .range(offset,offset+size-1).abortSignal(signal))
      rows.push(...page)
      if(page.length<size) return rows
    }
  }})
}

type Activity=Pick<Booking,'id'|'cliente'|'inicio'|'status'|'bairros'>

function RecentActivities({date,days}:{date:string;days:number}) {
  const id=useSession()!.user.id
  const start=new Date(`${date}T00:00:00-03:00`)
  const end=new Date(start.getTime()+days*86400000)
  const activity=useQuery({
    queryKey:[id,'agenda','atividade','confirmado',date,days],
    refetchInterval:15000,
    queryFn:()=>result<Activity[]>(db.from('agendamentos').select('id,cliente,inicio,status,bairros!inner(nome)')
      .eq('status','confirmado').gte('inicio',start.toISOString()).lt('inicio',end.toISOString()).order('inicio').order('id').limit(8)),
  })
  const rows=activity.data ?? []
  return <section className="space-y-3">
    <h2 className="text-xl">Agendamentos confirmados</h2>
    {activity.isPending ? <Skeleton/> : activity.isError ? <Retry reload={activity.refetch}/> : rows.length ?
      <div className="card overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead scope="col">Cliente</TableHead>
            <TableHead scope="col" aria-sort="ascending">Atendimento</TableHead>
            <TableHead scope="col">Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>{rows.map(row=><TableRow key={row.id}>
            <TableCell>{row.cliente}</TableCell>
            <TableCell><Link className="font-medium text-primary underline" to={`/app/agenda?data=${day(new Date(row.inicio))}&agendamento=${row.id}`}>{dateLabel(row.inicio)}</Link> · {row.bairros.nome}</TableCell>
            <TableCell><BookingStatus status={row.status}/></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div> :
      <Empty title="Nenhum agendamento confirmado" text="Confirme os pedidos na Agenda para vê-los aqui."><Link className="btn" to="/app/agenda">Abrir agenda</Link></Empty>}
  </section>
}

export function Dashboard({business}:{business:Business}) {
  const today=day()
  const [days,setDays]=useState(7)
  const query=useBookings(today,days)
  const rows=query.data ?? []
  const counts=[
    {label:'Agendamentos',value:rows.filter(row=>row.status==='confirmado').length,Icon:CalendarDays},
    {label:'Aguardando confirmação',value:rows.filter(row=>row.status==='pendente').length,Icon:Clock},
    {label:'Lavagens concluídas',value:rows.filter(row=>row.status==='concluido').length,Icon:CircleCheck},
  ]
  return <Page title="Visão geral"><div className="flex items-center gap-4">
    <BusinessLogo business={business}/>
    <div className="min-w-0 space-y-2"><h1 className="heading break-words">{business.nome}</h1><p className="capitalize text-muted-foreground">{format(parseISO(today),'EEEE, d MMMM',{locale:ptBR})}</p></div>
  </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Período dos indicadores">
      <button className={`btn ${days===7?'':'secondary'}`} aria-pressed={days===7} onClick={()=>setDays(7)}>Próximos 7 dias</button>
      <button className={`btn ${days===1?'':'secondary'}`} aria-pressed={days===1} onClick={()=>setDays(1)}>Hoje</button>
    </div>
    {query.isPending ? <Skeleton/> : query.isError ? <Retry reload={query.refetch}/> :
      <section aria-label="Indicadores do período" className="grid grid-cols-2 gap-2 xl:grid-cols-3 xl:gap-3">
        {counts.map(({label,value,Icon})=><Card className={`card max-xl:!p-3 space-y-1 xl:space-y-2 transition-shadow hover:shadow-md motion-safe:transition motion-safe:hover:-translate-y-1 ${label==='Aguardando confirmação' && value>0?'border-red-300':''}`} key={label}>
          <Icon size={20} className={label==='Aguardando confirmação' && value>0?'text-red-600':'text-primary'} aria-hidden/><h2 className={`text-xs xl:text-sm ${label==='Aguardando confirmação' && value>0?'font-semibold text-red-600':'text-muted-foreground'}`}>{label}</h2><p className={`break-words text-xl xl:text-2xl font-bold ${label==='Aguardando confirmação' && value>0?'text-red-600':''}`}>{value}</p>
        </Card>)}
      </section>}
    <nav className="flex flex-wrap gap-2" aria-label="Ações rápidas"><Link className="btn" to="/app/agenda">Abrir agenda</Link><Link className="btn secondary" to="/app/catalogo">Gerenciar catálogo</Link><Link className="btn secondary" to="/app/rota">Montar roteiro</Link></nav>
    <RecentActivities date={today} days={days}/>
  </Page>
}

function Retry({reload}:{reload:()=>unknown}) {
  return <Empty title="Falha ao carregar os dados" text="Verifique sua conexão e tente novamente."><button className="btn" onClick={()=>void reload()}>Recarregar</button></Empty>
}

type RouteAdvice={data:string;orientacao:string}
function validDay(value:string|null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime()) ? value : undefined
}
export function Agenda({route=false,businessName,businessSlug,logoUrl,confirmacaoAutomatica=false}:{route?:boolean;businessName?:string;businessSlug?:string;logoUrl?:string;confirmacaoAutomatica?:boolean}) {
  const features=useFeatures()
  const id=useSession()!.user.id
  const cache=useQueryClient()
  const [params,setParams]=useSearchParams()
  const selectedBooking=params.get('agendamento') ?? undefined
  const date=validDay(params.get('data')) ?? day()
  const requestedEnd=validDay(params.get('ate'))
  const end=requestedEnd && requestedEnd>=date ? requestedEnd : date
  const days=differenceInCalendarDays(parseISO(end),parseISO(date))+1
  const setPeriod=(start:string,finish:string)=>setParams(start===finish?{data:start}:{data:start,ate:finish},{replace:true})
  const [busy,setBusy]=useState(false)
  const [alternative,setAlternative]=useState<Booking>()
  const [completion,setCompletion]=useState<Booking>()
  const [settlement,setSettlement]=useState<Booking>()
  const [paymentBookingId,setPaymentBookingId]=useState<string>()
  const [confirmationPrompt,setConfirmationPrompt]=useState<Booking>()
  const [cancelPrompt,setCancelPrompt]=useState<Booking>()
  const [cancelPassword,setCancelPassword]=useState('')
  const [manualBooking,setManualBooking]=useState(false)
  const [advice,setAdvice]=useState<RouteAdvice>()
  const [analysisDay,setAnalysisDay]=useState<string>()
  const query=useBookings(date,days)
  const washers=useQuery({enabled:features.pro,queryKey:[id,'lavadores'],queryFn:()=>result<{id:string;nome:string}[]>(db.from('lavadores').select('id,nome').eq('user_id',id).eq('ativo',true).order('nome'))})
  async function assignWasher(row:Booking, lavador_id:string) {
    try { await result(db.from('agendamentos').update({lavador_id:lavador_id||null}).eq('id',row.id).eq('user_id',id)); await cache.invalidateQueries({queryKey:[id,'agenda']}); toast.success('Lavador atualizado.') }
    catch (error) { toast.error((error as {code?:string}).code==='23P01'?'Este lavador já está escalado para outro atendimento neste horário.':'Não foi possível atribuir o lavador.') }
  }
  const [visit,setVisit]=useState<MonthlyVisit>()
  const [resolving,setResolving]=useState(false)
  async function resolveMonthly(item:MonthlyPending, discard:boolean){
    if(discard && !window.confirm('Descartar a lavagem de '+item.assinaturas.cliente+' prevista para '+dateLabel(item.inicio_original)+'? Nenhum atendimento será criado.')) return
    setResolving(true)
    try{
      if(discard){
        await result(db.rpc('resolver_pendencia_mensal',{p_id:item.id,p_acao:'descartar'}))
        await monthlyPending.refetch()
        toast.success('Pendência descartada.')
      }else{
        const model=await result<MonthlyVisit['model']|null>(db.from('agendamentos')
          .select('placa_veiculo,modelo_veiculo,servico_id,bairro_id,retirada_devolucao,servicos(nome,minutos),bairros(nome)')
          .eq('user_id',id).eq('assinatura_id',item.assinatura_id)
          .order('inicio',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle())
        if(!model){toast.error('Esta assinatura não possui agendamento para usar como modelo.');return}
        setVisit({id:item.id,cliente:item.assinaturas.cliente,telefone:item.assinaturas.telefone,model})
        setManualBooking(true)
      }
    }catch{
      toast.error('Não foi possível acessar a pendência. Atualize a Agenda.')
      void monthlyPending.refetch()
    }finally{setResolving(false)}
  }
  type MonthlyPending={id:string;assinatura_id:string;inicio_original:string;motivo:string;
    assinaturas:{cliente:string;telefone:string;planos:{nome:string}}}
  const monthlyPending=useQuery({
    queryKey:[id,'agenda','mensais-pendentes'],enabled:features.pro&&!route,refetchInterval:15000,
    queryFn:()=>result<MonthlyPending[]>(
      db.from('pendencias_assinatura')
        .select('id,assinatura_id,inicio_original,motivo,assinaturas!inner(cliente,telefone,planos(nome))').is('encerrada_em',null)
        .eq('assinaturas.user_id',id).order('inicio_original'))
  })
  const pending=useQuery({queryKey:[id,'agenda','pendentes'],enabled:!route,refetchInterval:15000,
    queryFn:()=>result<Pick<Booking,'id'|'cliente'|'inicio'>[]>(db.from('agendamentos').select('id,cliente,inicio')
      .eq('status','pendente').order('created_at',{ascending:false}).limit(20))})
  const title=route?'Roteiro':'Agenda'
  const rows=(query.data ?? []).filter(row=>!route || row.status==='confirmado')
  const groups=new Map<string,Booking[]>()
  for(const row of rows) {
    const visitDate=day(new Date(row.inicio))
    const group=groups.get(visitDate)
    if(group) group.push(row)
    else groups.set(visitDate,[row])
  }
  const routeDays=Array.from(groups.keys())
  const routeDay=analysisDay && groups.has(analysisDay) ? analysisDay : routeDays[0]
  async function recordEntry(row:Booking) {
    setBusy(true)
    try {
      await result(db.rpc('registrar_entrada_veiculo',{p_id:row.id}))
      await cache.invalidateQueries({queryKey:[id,'agenda']})
      toast.success('Entrada do veículo registrada.')
    } catch {
      toast.error('Não foi possível registrar a entrada. Confira se o pedido está confirmado.')
    } finally {setBusy(false)}
  }
  async function update(row:Booking,status:'confirmado'|'concluido'|'cancelado',entry:string|null=null) {
    setBusy(true)
    try {
      if(status==='confirmado') {
        await result(db.rpc('confirmar_agendamento',{p_id:row.id}))
        if(features.pro && row.aceita_confirmacao_whatsapp) {
          void db.functions.invoke<{status:string}>('whatsapp-confirmation',{body:{id:row.id}})
            .then(({data,error})=>{if(!error && data?.status==='submitted') toast.success('Confirmação encaminhada ao WhatsApp.'); else setConfirmationPrompt(row)})
            .catch(()=>setConfirmationPrompt(row))
        } else setConfirmationPrompt(row)
      } else if(status==='concluido') {
        await result(db.rpc('concluir_lavagem',{p_id:row.id,p_entrada:entry}))
        setCompletion(undefined)
        if(Number(row.valor)>0) {
          void cache.fetchQuery({queryKey:chargeKey(id,row.id),queryFn:()=>loadCharge(row.id),staleTime:0})
            .then(charge=>{if(charge && Number(charge.saldo)>0) setSettlement(row)})
            .catch(()=>toast.info('Você pode consultar o pagamento nos detalhes do pedido.'))
        }
        if(features.pro && row.aceita_conclusao_whatsapp) {
          const fallback='Lavagem concluída. Use “Avisar cliente no WhatsApp” para enviar o aviso manualmente.'
          void db.functions.invoke<{status:string}>('whatsapp-completion',{body:{id:row.id}})
            .then(({data,error})=>{
              if(error || data?.status!=='submitted') {toast.info(fallback);return}
              void cache.invalidateQueries({queryKey:[id,'agenda']})
              toast.success('Aviso de conclusão encaminhado ao WhatsApp.')
            })
            .catch(()=>toast.info(fallback))
        }
      } else if(status==='cancelado') await result(db.rpc('cancelar_agendamento',{p_id:row.id}))
      else await result(db.from('agendamentos').update({status}).eq('id',row.id).eq('status',row.status).select('id').single())
      await cache.invalidateQueries({queryKey:[id,'agenda']})
      await cache.invalidateQueries({queryKey:[id,'assinaturas']})
      await cache.invalidateQueries({queryKey:[id,'financeiro']})
      toast.success(status==='concluido'?'Lavagem concluída.':'Agendamento atualizado.')
    } catch (error) {
      if ((error as {code?:string}).code==='23P01') {
        toast.error('Todas as vagas disponíveis estão ocupadas nesse horário.')
        if (status==='confirmado' && businessSlug) setAlternative(row)
      } else toast.error('Não foi possível atualizar. Confira o status e o horário do pedido.')
    } finally {setBusy(false)}
  }
  async function generate() {
    if(!routeDay) return
    setBusy(true)
    setAdvice(undefined)
    try {
      const response=await result<RouteAdvice>(db.functions.invoke('ai-generate',{body:{tipo:'roteiro',data:routeDay}}))
      setAdvice(response)
      toast.success('Orientação do roteiro gerada.')
    } catch { toast.error('A IA está indisponível. Confira a ordem dos atendimentos confirmados abaixo.') }
    finally {setBusy(false)}
  }
  const period=<BookingPeriod start={date} end={end} onChange={(start,finish)=>{
    setPeriod(start,finish)
    setAnalysisDay(undefined)
    setAdvice(undefined)
  }}/>
  return <Page title={title}><h1 className="heading">{title}</h1>
    {!route && <button type="button" className="btn" onClick={()=>setManualBooking(true)}>Novo atendimento manual</button>}
    {!route && <ManualBooking key={visit?.id??"manual"} visit={visit} open={manualBooking} close={()=>{setManualBooking(false);setVisit(undefined)}}/>}
    {alternative && businessSlug && <BookingAlternatives booking={alternative} slug={businessSlug} close={()=>setAlternative(undefined)}/>}
    {completion && <ServiceCompletion booking={completion} busy={busy} close={()=>setCompletion(undefined)}
      confirm={entry=>void update(completion,'concluido',entry)}/>}
    {settlement && <Dialog open onOpenChange={open=>{if(!open) setSettlement(undefined)}}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <DialogTitle>Lavagem concluída</DialogTitle>
        <DialogDescription>O pedido de {settlement.cliente} ainda tem saldo a receber.</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn secondary" onClick={()=>setSettlement(undefined)}>Receber depois</button>
          <button type="button" className="btn" onClick={()=>{setPaymentBookingId(settlement.id);setSettlement(undefined)}}>Registrar pagamento</button>
        </div>
      </DialogContent>
    </Dialog>}
    {paymentBookingId && <PaymentDrawer bookingId={paymentBookingId} businessName={businessName ?? 'AutoClean'} logoUrl={logoUrl} close={()=>setPaymentBookingId(undefined)}/>}
    {confirmationPrompt && <Dialog open onOpenChange={open=>{if(!open) setConfirmationPrompt(undefined)}}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <DialogTitle>Enviar confirmação pelo WhatsApp?</DialogTitle>
        <DialogDescription>O pedido de {confirmationPrompt.cliente} está confirmado. Você pode abrir o WhatsApp com a mensagem preenchida.</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn secondary" onClick={()=>setConfirmationPrompt(undefined)}>Agora não</button>
          <a className="btn" target="_blank" rel="noopener noreferrer" href={confirmationLink(confirmationPrompt,businessName)}
            onClick={()=>setConfirmationPrompt(undefined)}>Abrir WhatsApp</a>
        </div>
      </DialogContent>
    </Dialog>}
    {cancelPrompt && <Dialog open onOpenChange={open=>{if(!open){setCancelPrompt(undefined);setCancelPassword('')}}}><DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl"><DialogTitle>Cancelar atendimento?</DialogTitle><DialogDescription>O atendimento de {cancelPrompt.cliente} será cancelado e o horário ficará disponível novamente. Confirme com sua senha de login.</DialogDescription><form className="space-y-3" onSubmit={async event=>{event.preventDefault();const user=(await db.auth.getUser()).data.user;const check=user?.email?await db.auth.signInWithPassword({email:user.email,password:cancelPassword}):{error:new Error('sessão')};if(check.error){toast.error('Senha incorreta. O atendimento não foi cancelado.');return}await update(cancelPrompt,'cancelado');setCancelPrompt(undefined);setCancelPassword('')}}><input className="field" type="password" required autoFocus placeholder="Senha de login" value={cancelPassword} onChange={event=>setCancelPassword(event.target.value)}/><div className="flex justify-end gap-2"><button type="button" className="btn secondary" onClick={()=>setCancelPrompt(undefined)}>Voltar</button><button type="submit" className="btn bg-destructive text-destructive-foreground" disabled={busy}>Confirmar cancelamento</button></div></form></DialogContent></Dialog>}
    {route ? <>
      {period}
      <div className="flex flex-wrap items-end gap-3">
        {routeDays.length>1 && <label className="label">Dia para análise
          <select className="field" value={routeDay} onChange={event=>{setAnalysisDay(event.target.value);setAdvice(undefined)}}>
            {routeDays.map(value=><option key={value} value={value}>{format(parseISO(value),'dd/MM/yyyy')}</option>)}
          </select>
        </label>}
        {features.premium && <button className="btn" disabled={busy || !routeDay} onClick={generate}>Analisar roteiro com IA</button>}
      </div>
      {features.premium && advice && advice.data===routeDay && <section className="card space-y-2"><h2>Orientação para a equipe · {format(parseISO(advice.data),'dd/MM/yyyy')}</h2><p className="whitespace-pre-wrap break-words">{advice.orientacao}</p></section>}
      {query.isPending ? <Skeleton/> : query.isError ? <Retry reload={query.refetch}/> : !rows.length ?
        <Empty title="Nenhum atendimento confirmado" text="Confirme os pedidos ou selecione outro período."><Link className="btn" to="/app/agenda">Abrir agenda</Link></Empty> :
        Array.from(groups,([visitDate,bookings])=><section key={visitDate} className="space-y-2">
          {days>1 && <h2 className="text-xl">{format(parseISO(visitDate),'dd/MM/yyyy')}</h2>}
          <ol className="grid gap-3">{bookings.map(row=><li key={row.id} className="card space-y-3">
            <div className="flex flex-wrap justify-between gap-2"><h2 className="break-words text-lg">{row.bairros.nome} · {row.servicos.nome}</h2><BookingStatus status={row.status}/></div>
            <BookingDetails booking={row}/>
          </li>)}</ol>
        </section>)}
    </> : <>
      <section className="space-y-4">
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"><strong>Confirmação automática: {confirmacaoAutomatica?'ativada':'desativada'}</strong><Link className="ml-2 underline" to="/configuracoes">Alterar em Configurações</Link></div>
        {!features.pro?null:monthlyPending.isError ? <Retry reload={monthlyPending.refetch}/> :
          !!monthlyPending.data?.length && <section className="rounded-xl border border-amber-400/60 bg-amber-400/10 p-4">
            <h2>Planos mensais · Pendências ({monthlyPending.data.length})</h2>
            <ul className="divide-y divide-border">{monthlyPending.data.map(item=>
              <li key={item.id} className="py-2 text-sm">
                <strong>{item.motivo}</strong> · {item.assinaturas.cliente} · {item.assinaturas.planos.nome}
                <span className="block">Previsão original: {dateLabel(item.inicio_original)}</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="btn" disabled={resolving} onClick={()=>void resolveMonthly(item,false)}>Agendar</button>
                  <button type="button" className="btn secondary" disabled={resolving} onClick={()=>void resolveMonthly(item,true)}>Descartar</button>
                </div>
              </li>)}</ul>
          </section>}
        <AgendaTable bookings={rows} loading={query.isPending} failed={query.isError} reload={()=>void query.refetch()}
          period={date+end} periodControl={period} clearPeriod={()=>{setParams({},{replace:true});setAnalysisDay(undefined);setAdvice(undefined)}} busy={busy} confirm={row=>void update(row,'confirmado')} cancel={row=>setCancelPrompt(row)}
          suggest={row=>{if(businessSlug) setAlternative(row)}}
          washers={washers.data ?? []} assignWasher={(row,value)=>void assignWasher(row,value)}
          selectedBooking={selectedBooking} details={row=><BookingDetails booking={row} businessName={businessName}
            actions={{busy,recordEntry:()=>void recordEntry(row),complete:()=>setCompletion(row),openPayment:()=>setPaymentBookingId(row.id)}}/>}/>
      </section>
      <details className="card space-y-3">
        <summary className="cursor-pointer font-semibold">Pedidos aguardando confirmação</summary>
        {pending.isPending ? <Skeleton/> : pending.isError ? <Retry reload={pending.refetch}/> : pending.data.length ?
          <ul className="divide-y divide-border">{pending.data.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="break-words">{row.cliente} · {dateLabel(row.inicio)}</span>
            <Link className="btn secondary" to={`/app/agenda?data=${day(new Date(row.inicio))}`}>Ver na agenda</Link>
          </li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum pedido pendente.</p>}
      </details>
    </>}
  </Page>
}

