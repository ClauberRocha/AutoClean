import { Offers, useOffers } from './Offers'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate } from 'react-router-dom'
import { Building2, CalendarClock, RefreshCw, Search, ShieldCheck, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { db, day, dateLabel, digits, formatBrazilianPhone, money, result } from '../data'
import { useSession, useAdmin, useBusiness } from '../session'
import { Page, Skeleton } from '../ui'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'

const statuses={teste:'Em teste',ativa:'Ativa',vencida:'Vencida',suspensa:'Suspensa'}
const actions={trocar:'Trocar plano',oferta:'Editar oferta',cadastro:'Editar cadastro',prorrogar:'Prorrogar teste',ativar:'Ativar assinatura',
  renovar:'Renovar assinatura',suspender:'Suspender acesso',reativar:'Reativar acesso'}
type Action=keyof typeof actions
type Account={plano_comercial:string|null;conta:string;nome:string|null;email:string|null;telefone:string|null;slug:string|null;
  plano:string;situacao:keyof typeof statuses;validade:string|null;mensalidade:number|null;revisao:number;atualizado:string|null}
type Change={instante:string;acao:Action;motivo:string;operador:string;
  antes:Record<string,unknown>;depois:Record<string,unknown>}
const date=(value:string|null)=>value?value.split('-').reverse().join('/'):'Sem data'
const colors={ativa:'bg-emerald-100 text-emerald-900',teste:'bg-sky-100 text-sky-900',
  vencida:'bg-amber-100 text-amber-900',suspensa:'bg-red-100 text-red-900'}
type Presence='Online'|'Offline'|'Verificando…'|'Indisponível'
function Status({account,connection}:{account:Account;connection:Presence}){
  return <div className="flex flex-wrap items-center gap-1.5">
    <span className={'inline-block rounded-full px-3 py-1 text-xs font-semibold '+colors[account.situacao]}>
      {statuses[account.situacao]}
    </span>
    <span title="Online quando o AutoClean recebeu um sinal da conta nos últimos 75 segundos."
      className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold '+
        (connection==='Online'?'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200':'bg-muted text-muted-foreground')}>
      <span aria-hidden className={'size-2 rounded-full '+(connection==='Online'?'bg-emerald-600':connection==='Offline'?'bg-slate-500':'bg-amber-500')}/>
      {connection}
    </span>
  </div>
}

export default function Admin(){
  const session=useSession()
  const role=useAdmin()
  if(session===undefined) return <Skeleton/>
  if(!session) return <Navigate to="/login" replace/>
  if(role.isPending) return <Skeleton/>
  if(role.isError) return <button className="btn m-6" onClick={()=>void role.refetch()}>Verificar acesso novamente</button>
  if(!role.data) return <Navigate to="/app" replace/>
  return <Panel key={session.user.id} operator={session.user.id}/>
}

function Panel({operator}:{operator:string}){
  const business=useBusiness()
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('')
  const [limit,setLimit]=useState(25)
  const [selected,setSelected]=useState<Account>()
  const accounts=useQuery({queryKey:[operator,'consulti'],refetchInterval:60000,
    queryFn:async()=>{
      const list:Account[]=[]
      for(let offset=0;;offset+=250){
        const page=await result<Account[]>(db.rpc('consulti_clientes').order('nome').order('conta').range(offset,offset+249))
        list.push(...page)
        if(page.length<250) return list
      }
    }})
  const presence=useQuery({
    queryKey:[operator,'presenca-clientes'],refetchInterval:15000,staleTime:0,retry:false,
    queryFn:async()=>new Set(await result<string[]>(db.rpc('consulti_online').abortSignal(AbortSignal.timeout(10000))))
  })
  function connection(account:Account):Presence{
    if(presence.isError||presence.isPaused) return 'Indisponível'
    if(!presence.data) return 'Verificando…'
    return presence.data.has(account.conta)?'Online':'Offline'
  }
  const rows=accounts.data??[]
  const active=rows.filter(r=>r.situacao==='ativa')
  const term=search.trim().toLocaleLowerCase('pt-BR')
  const visible=rows.filter(r=>(!filter || r.situacao===filter) &&
    [r.nome,r.email,r.slug,r.telefone].some(v=>(v??'').toLocaleLowerCase('pt-BR').includes(term)))
  const summary=[
    {title:'Estabelecimentos',value:rows.filter(r=>r.nome).length,Icon:Building2},
    {title:'Assinaturas ativas',value:active.length,Icon:ShieldCheck},
    {title:'Contas em teste',value:rows.filter(r=>r.situacao==='teste').length,Icon:CalendarClock},
    {title:'Mensalidades ativas',value:money(active.reduce((n,r)=>n+Number(r.mensalidade??0),0)),Icon:Wallet}
  ]
  return <Page title="Administração da Consulti">
    <header className="border-b border-border bg-card">
      <div className="shell flex flex-wrap items-center justify-between gap-3 py-4">
        <strong className="flex items-center gap-2"><ShieldCheck className="text-primary"/> Consulti Software</strong>
        <div className="flex gap-2"><Link to={business.data?"/app":"/onboarding"} className="btn secondary">{business.data?"Meu AutoClean":"Cadastrar meu negócio"}</Link>
          <button type="button" className="btn secondary" onClick={()=>void db.auth.signOut()}>Sair</button></div>
      </div>
    </header>
    <main className="shell space-y-5 py-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold text-primary">AutoClean · Administração geral</p>
          <h1 className="heading">Estabelecimentos e assinaturas</h1></div>
        <button className="btn secondary" disabled={accounts.isFetching} onClick={()=>{void accounts.refetch();void presence.refetch()}}>
          <RefreshCw size={16} aria-hidden/>Atualizar</button>
      </div>
      {accounts.isPending?<Skeleton/>:accounts.isError?<p role="alert">Não foi possível carregar as contas. Verifique seu acesso e atualize.</p>:<>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {summary.map(({title,value,Icon})=><div key={title} className="card !p-4">
            <Icon className="mb-3 text-primary" size={20} aria-hidden/>
            <p className="text-sm text-muted-foreground">{title}</p>
            <strong className="break-words text-xl sm:text-2xl">{value}</strong>
          </div>)}
        </section>
        <p className="text-sm text-muted-foreground">Mensalidades contratadas, sem confirmação de recebimento. As datas seguem o horário de Fortaleza.</p>
        <Offers/>
        <section className="card space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="label min-w-0 grow"><span className="flex items-center gap-2"><Search size={15}/>Buscar conta</span>
              <input type="search" className="field" placeholder="Nome, e-mail, telefone ou endereço público" value={search} onChange={e=>setSearch(e.target.value)}/></label>
            <label className="label">Situação<select className="field" value={filter} onChange={e=>setFilter(e.target.value)}>
              <option value="">Todas</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select></label>
          </div>
          <p className="text-sm text-muted-foreground">{visible.length} de {rows.length} contas</p>
          <ul className="divide-y divide-border">{visible.slice(0,limit).map(r=><li key={r.conta}
            className="grid items-center gap-3 py-4 md:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
            <div className="break-words"><h2>{r.nome||'Cadastro incompleto'}</h2><p className="text-sm">{r.email}</p>
              <span className="text-sm text-muted-foreground">{formatBrazilianPhone(r.telefone??'')}</span></div>
            <div><Status account={r} connection={connection(r)}/><p className="mt-1 text-sm">Até {date(r.validade)}</p></div>
            <span className="text-sm"><strong className="block">{r.plano_comercial??(r.plano==='trial'?'Premium':'Sem plano definido')}</strong>
              {(r.plano_comercial??'Premium')==='Premium' && ['ativa','teste'].includes(r.situacao) &&
                <span className="block text-xs text-primary">Suporte prioritário</span>}
              {r.plano==='trial'?'Teste gratuito':r.mensalidade==null?'Valor não definido':money(r.mensalidade)+'/mês'}</span>
            <button className="btn" onClick={()=>setSelected(r)}>Gerenciar</button>
          </li>)}</ul>
          {visible.length>limit && <button type="button" className="btn secondary" onClick={()=>setLimit(n=>n+25)}>Mostrar mais</button>}
          {!visible.length && <p>Nenhuma conta encontrada.</p>}
        </section>
      </>}
      {selected && <Manage connection={connection(selected)} account={selected} operator={operator} close={()=>setSelected(undefined)}/>}
    </main>
  </Page>
}

function Manage({account:r,operator,close,connection}:{account:Account;connection:Presence;operator:string;close:()=>void}){
  const cache=useQueryClient()
  const [action,setAction]=useState<Action>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const history=useQuery({queryKey:[operator,'consulti',r.conta],queryFn:()=>result<Change[]>(
    db.rpc('consulti_historico',{p_conta:r.conta})),staleTime:0})
  const choices:Action[]=r.situacao==='suspensa'?['reativar']:
    r.plano==='trial'?['ativar','prorrogar','suspender']:['renovar','trocar','suspender']
  if(r.nome) choices.unshift('cadastro')
  const offers=useOffers()
  const [tier,setTier]=useState(r.plano_comercial??'')
  const offer=offers.data?.find(o=>o.codigo===tier)
  const paid=action==='ativar'||action==='renovar'
  const contract=paid||action==='trocar'
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!action||busy) return
    const fields=new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try{
      await result(contract?db.rpc('consulti_contratar',{
        p_conta:r.conta,p_revisao:r.revisao,p_acao:action,p_motivo:fields.get('motivo'),
        p_validade:fields.get('validade'),p_valor:Number(fields.get('valor')),p_codigo:tier
      }):db.rpc('consulti_alterar',{
        p_conta:r.conta,p_revisao:r.revisao,p_acao:action,p_motivo:fields.get('motivo'),
        p_validade:fields.get('validade'),p_valor:null,
        p_nome:fields.get('nome'),p_telefone:action==='cadastro'?digits(String(fields.get('telefone'))):null,
        p_atualizado:r.atualizado
      }))
      await cache.invalidateQueries({queryKey:[operator,'consulti']})
      if(r.conta===operator) await cache.invalidateQueries({queryKey:[operator]})
      toast.success('Alteração registrada no histórico.')
      close()
    }catch(err){
      const api=err as {code:string;message:string}
      setError(['22023','40001','42501'].includes(api.code)?api.message:'Não foi possível salvar. Atualize a lista e tente novamente.')
    }finally{setBusy(false)}
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!busy)close()}}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl">
      <DialogTitle className="break-words pr-6">{r.nome||'Cadastro incompleto'}</DialogTitle>
      <DialogDescription className="break-words">{r.email}<span className="block">Validade atual: {date(r.validade)}</span></DialogDescription>
      <Status account={r} connection={connection}/>
      <div className="flex flex-wrap gap-2">{choices.map(k=><button key={k} type="button" disabled={busy}
        className={'btn '+(k===action?'':'secondary')} aria-pressed={k===action}
        onClick={()=>{setError('');setAction(k)}}>{actions[k]}</button>)}</div>
      {action && <form key={action} className="grid gap-3" onSubmit={submit}>
        {action==='cadastro' && <>
          <label className="label">Nome do estabelecimento<input className="field" name="nome" defaultValue={r.nome??''} required minLength={2} maxLength={100}/></label>
          <label className="label">Telefone com DDD<input className="field" name="telefone" type="tel" defaultValue={r.telefone??''} required/></label>
        </>}
        {(paid||action==='prorrogar') && <label className="label">Novo último dia de acesso
          <input type="date" name="validade" className="field" required min={day()}/></label>}
        {contract && <label className="label">Plano comercial
          <select className="field" required value={tier} onChange={e=>setTier(e.target.value)}>
            <option value="">Selecione o plano</option>
            {offers.data?.map(o=><option key={o.codigo} value={o.codigo}>{o.codigo} · {money(o.preco)}</option>)}
          </select>
        </label>}
        {action==='trocar' && <p>A troca é imediata e preserva o vencimento. Recursos fora do plano ficam indisponíveis.</p>}
        {contract && <label className="label">Mensalidade acordada (R$)
          <input className="field" name="valor" type="number" min="0" step="0.01" required key={tier} defaultValue={tier===r.plano_comercial?r.mensalidade??offer?.preco:offer?.preco}/></label>}
        {action==='suspender' && <p role="alert">A suspensão interrompe as operações e novos pedidos. Os registros e o backup serão preservados.</p>}
        {action==='reativar' && <p>A validade anterior será mantida. Se já venceu, prorrogue o teste ou renove após reativar.</p>}
        <label className="label">Motivo da alteração<textarea className="field" name="motivo" required minLength={3} maxLength={300}/></label>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <button type="submit" className={'btn '+(action==='suspender'?'!bg-red-700 !text-white':'')} disabled={busy}>
          {busy?'Salvando…':'Confirmar · '+actions[action]}</button>
      </form>}
      <details><summary className="cursor-pointer font-semibold">Histórico das últimas 20 alterações</summary>
        {history.isError?'Histórico indisponível.':history.isPending?'Carregando…':!history.data.length?'Nenhuma alteração registrada.':
          history.data.map((h,i)=><div key={i} className="border-b border-border py-3 text-sm">
            <strong>{actions[h.acao]} {String(h.depois.codigo??'')}</strong> · {dateLabel(h.instante)}
            <p className="break-words">{h.motivo}</p>
            <p className="break-all text-xs text-muted-foreground">Responsável: {h.operador===operator?'Você':h.operador}</p>
          </div>)}
      </details>
    </DialogContent>
  </Dialog>
}
