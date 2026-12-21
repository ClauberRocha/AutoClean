import { useFeatures } from '../session'
import { toast } from 'sonner'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { FileSpreadsheet, FilterX, CalendarClock, Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import { BookingStatus } from '../components/BookingStatus'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { dateLabel, bookingStatusLabels, type Booking } from '../data'
import { documentCharacters } from '../customerDocument'
import { paymentStatusLabels } from '../payments'
import { Empty, Skeleton } from '../ui'

const originalDate=new Intl.DateTimeFormat('pt-BR',{
  weekday:'long',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'America/Fortaleza'
})
const sizes=[5,10,20,50]
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim()

function Elapsed({start,end}:{start:string|null;end:string|null}) {
  const [now,setNow]=useState(()=>Date.now())
  useEffect(()=>{if(!start || end) return; const timer=window.setInterval(()=>setNow(Date.now()),1000); return ()=>window.clearInterval(timer)},[start,end])
  if(!start) return <span className="text-muted-foreground">—</span>
  const total=Math.max(0,Math.floor(((end?new Date(end).getTime():now)-new Date(start).getTime())/1000))
  const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60
  return <span className={end?'':'font-mono font-semibold text-primary'}>{h?`${h}h ${String(m).padStart(2,'0')}min`:`${m}min ${String(s).padStart(2,'0')}s`}</span>
}

export function AgendaTable({bookings,loading,failed,reload,period,periodControl,clearPeriod,busy,confirm,cancel,suggest,details,washers,assignWasher,selectedBooking}:{
  bookings:Booking[];loading:boolean;failed:boolean;reload:()=>void;period:string;busy:boolean
  periodControl:ReactNode;clearPeriod:()=>void
  confirm:(row:Booking)=>void;cancel:(row:Booking)=>void;suggest:(row:Booking)=>void;details:(row:Booking)=>ReactNode
  washers:Array<{id:string;nome:string}>;assignWasher:(row:Booking,value:string)=>void
  selectedBooking?:string
}) {
  const features=useFeatures()
  const [exporting,setExporting]=useState(false)
  const [plate,setPlate]=useState('')
  const [customer,setCustomer]=useState('')
  const [status,setStatus]=useState<string[]>([])
  const [size,setSize]=useState(10)
  const [pagination,setPagination]=useState({period,page:1})
  const [expanded,setExpanded]=useState<string|undefined>(selectedBooking)
  useEffect(()=>{if(selectedBooking) setExpanded(selectedBooking)},[selectedBooking])
  const customerText=normalize(customer)
  const document=documentCharacters(customer)
  const queryPlate=documentCharacters(plate)
  const filtered=bookings.filter(row=>
    (!status.length || status.includes(row.status))
    && (!queryPlate || row.placa_veiculo?.includes(queryPlate))
    && (!customerText || normalize(row.cliente).includes(customerText) || (!!document && row.cliente_documento?.includes(document)))
  )
  async function exportAgenda(){
    setExporting(true)
    try{
      const {downloadAgenda}=await import('../exportAgenda')
      await downloadAgenda(filtered,washers,period)
    }catch{toast.error('Não foi possível exportar a agenda. Tente novamente.')}
    finally{setExporting(false)}
  }
  const pages=Math.max(1,Math.ceil(filtered.length/size))
  const page=Math.min(pagination.period===period?pagination.page:1,pages)
  const visible=filtered.slice((page-1)*size,page*size)
  const goTo=(page:number)=>setPagination({period,page})

  return <>
    <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      {periodControl}
      <button type="button" className="btn secondary" onClick={()=>{
        setPlate('');setCustomer('');setStatus([]);setExpanded(undefined);goTo(1);clearPeriod()
      }}><FilterX size={18} aria-hidden/>Remover filtros</button>
      {features.pro && <button type="button" className="btn !bg-emerald-700 !text-white" title="Exportar todos os resultados filtrados para Excel"
        disabled={loading || failed || exporting || !filtered.length} onClick={exportAgenda}>
        <FileSpreadsheet size={19} aria-hidden/>{exporting?'Exportando…':'Excel'}
      </button>}
    </div>
    <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Filtros da agenda">
      <label className="label">Placa<input className="field w-36" value={plate} placeholder="ABC1D23" onChange={event=>{setPlate(event.target.value.toUpperCase());goTo(1)}}/></label>
      <label className="label min-w-0">Cliente / CPF ou CNPJ<input className="field min-w-0" value={customer} placeholder="Nome ou documento" onChange={event=>{setCustomer(event.target.value);goTo(1)}}/></label>
      <div className="label relative"><span>Status</span><details className="relative"><summary className="field flex min-w-40 cursor-pointer list-none items-center justify-between">{status.length?`${status.length} selecionado(s)`:'Todos'}<span aria-hidden>⌄</span></summary><div className="absolute right-0 z-20 mt-1 min-w-48 rounded-lg border border-border bg-background p-2 shadow-lg">{Object.entries(bookingStatusLabels).map(([key,label])=><label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-muted"><input type="checkbox" checked={status.includes(key)} onChange={event=>{setStatus(current=>event.target.checked?[...current,key]:current.filter(value=>value!==key));goTo(1)}}/>{label}</label>)}</div></details></div>
      <label className="label">Por página<select className="field" aria-label="Por página" value={size} onChange={event=>{setSize(Number(event.target.value));goTo(1)}}>
        {sizes.map(value=><option value={value} key={value}>{value}</option>)}
      </select></label>
    </div>
    </div>
    {loading ? <Skeleton/> : failed ?
      <Empty title="Falha ao carregar a agenda" text="Confira a conexão e tente novamente."><button type="button" className="btn" onClick={reload}>Recarregar</button></Empty> :
      !visible.length ? <Empty title="Nenhum agendamento encontrado" text="Escolha outro período ou mude os filtros.">
      {(plate || customer || status.length) && <button type="button" className="btn secondary" onClick={()=>{setPlate('');setCustomer('');setStatus([]);goTo(1)}}>Limpar filtros</button>}
      </Empty> : <>
      <div className="card !p-0">
        <Table aria-label="Agendamentos do período">
          <TableHeader><TableRow>
            <TableHead scope="col">Detalhes</TableHead><TableHead scope="col">Cliente</TableHead>
            <TableHead scope="col">Atendimento</TableHead><TableHead scope="col">Status e ações</TableHead>{features.pro && <TableHead scope="col">Lavador</TableHead>}<TableHead scope="col">Tempo</TableHead>
          </TableRow></TableHeader>
          <TableBody>{visible.map(row=>{
            const open=expanded===row.id
            const payment=Array.isArray(row.cobrancas)?row.cobrancas[0]:row.cobrancas
            return <Fragment key={row.id}>
              <TableRow className={row.entrada_real && row.status==='confirmado' ? 'bg-[#F6E4A6] hover:bg-[#F6E4A6]' : undefined}>
                <TableCell><button type="button" className="btn secondary size-11 p-0" aria-expanded={open}
                  aria-label={`Detalhes do agendamento de ${row.cliente}`} onClick={()=>setExpanded(open?undefined:row.id)}>
                  {open?<ChevronDown size={18} aria-hidden/>:<ChevronRight size={18} aria-hidden/>}
                </button></TableCell>
                <TableCell>{row.cliente}{row.placa_veiculo && <span className="block text-xs text-muted-foreground">{row.placa_veiculo}</span>}</TableCell>
                <TableCell><span className="whitespace-nowrap">{dateLabel(row.inicio)}</span>
                  {row.inicio_original && <span className="block text-xs font-medium text-primary">
                    Remarcada automaticamente (era {originalDate.format(new Date(row.inicio_original))})
                  </span>}<span className="block text-xs text-muted-foreground">{row.servicos.nome} · {row.bairros.nome}</span></TableCell>
                <TableCell><div className="flex min-w-36 flex-wrap items-center gap-1.5">
                  <div><BookingStatus status={row.status}/>
                    {['confirmado','concluido'].includes(row.status) && row.confirmacao_origem && <p className="mt-1 text-xs text-muted-foreground">{row.confirmacao_origem==='automatica'?'Automático':row.confirmacao_origem==='manual'?'Manual':'Atendimento manual'}</p>}
                    {row.status==='cancelado' ? <p className="mt-1 text-xs font-semibold text-muted-foreground">Cancelado · sem cobrança ativa</p> : payment && <p className={`mt-1 text-xs ${payment.status==='pendente'?'font-semibold text-destructive':'text-muted-foreground'}`}>{row.plano_id?'Mensalidade':'Pagamento'} · {paymentStatusLabels[payment.status]}</p>}
                    {row.plano_id && Number(row.valor)===0 && <p className="mt-1 text-xs text-muted-foreground">Incluída no plano</p>}
                  </div>
                  <div className="flex gap-1" role="group" aria-label={`Ações de ${row.cliente}`}>
                    <button type="button" className="btn secondary size-11 p-0" disabled={busy || row.status!=='pendente'} title="Confirmar" aria-label="Confirmar" onClick={()=>confirm(row)}><Check size={17} aria-hidden/></button>
                    <button type="button" className="btn secondary size-11 p-0" disabled={busy || !['pendente','confirmado'].includes(row.status)} title="Cancelar" aria-label="Cancelar" onClick={()=>cancel(row)}><X size={17} aria-hidden/></button>
                    <button type="button" className="btn secondary size-11 p-0" disabled={busy || !['pendente','cancelado'].includes(row.status)} title="Sugerir horário" aria-label="Sugerir horário" onClick={()=>suggest(row)}><CalendarClock size={17} aria-hidden/></button>
                  </div>
                </div></TableCell>
                {features.pro && <TableCell>{row.status!=='cancelado' ? <select className="field h-8 min-w-32 py-1 text-xs" aria-label={`Lavador de ${row.cliente}`} value={row.lavador_id ?? ''} onChange={event=>assignWasher(row,event.target.value)}><option value="">Selecionar lavador</option>{washers.map(washer=><option key={washer.id} value={washer.id}>{washer.nome}</option>)}</select> : <span className="text-muted-foreground">—</span>}</TableCell>}
                <TableCell><Elapsed start={row.entrada_real} end={row.conclusao_real}/></TableCell>
              </TableRow>
              {open && <TableRow><TableCell colSpan={features.pro?6:5} className="whitespace-normal bg-muted/30 p-4">{details(row)}</TableCell></TableRow>}
            </Fragment>
          })}</TableBody>
        </Table>
      </div>
      <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Paginação da agenda">
        <p className="text-sm text-muted-foreground" aria-live="polite">{(page-1)*size+1}–{Math.min(page*size,filtered.length)} de {filtered.length} · Página {page} de {pages}</p>
        <div className="flex gap-2">
          <button type="button" className="btn secondary" disabled={page<=1} onClick={()=>goTo(page-1)}>Anterior</button>
          <button type="button" className="btn secondary" disabled={page>=pages} onClick={()=>goTo(page+1)}>Próxima</button>
        </div>
      </nav>
      </>}
  </>
}

