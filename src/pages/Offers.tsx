import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { db, money, result } from '../data'
import { useCommercialProfile, useSession } from '../session'

type Offer={codigo:string;preco:number;whatsapp:number|null;ia:number|null;revisao:number}
export function useOffers(){
  const id=useSession()?.user.id
  return useQuery({queryKey:[id,'ofertas'],enabled:!!id,refetchInterval:60000,
    queryFn:()=>result<Offer[]>(db.from('planos_comerciais').select('*').order('codigo'))})
}

export function Offers(){
  const offers=useOffers()
  return <details className="card">
    <summary className="cursor-pointer font-semibold">Planos comerciais · Preços e franquias</summary>
    <p className="my-3 text-sm">Os preços sugeridos preservam os contratos em vigor. Franquias valem imediatamente por estabelecimento e mês de Fortaleza, inclusive no teste Premium. Cada tentativa de envio ao fornecedor consome uma unidade. Deixe em branco para uso ilimitado ou digite zero para bloquear.</p>
    {offers.isError?<p role="alert">Falha ao consultar ofertas.</p>:<div className="grid gap-3 lg:grid-cols-3">
      {offers.data?.map(o=><OfferForm key={o.codigo} offer={o}/>)}
    </div>}
  </details>
}

function OfferForm({offer}:{offer:Offer}){
  const [initial,setInitial]=useState(offer)
  const [busy,setBusy]=useState(false)
  const cache=useQueryClient()
  const {codigo,revisao}=initial
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const fields=new FormData(e.currentTarget)
    const limit=(key:string)=>fields.get(key)===''?null:Number(fields.get(key))
    const changes={preco:Number(fields.get('preco')),whatsapp:limit('whatsapp'),ia:limit('ia')}
    setBusy(true)
    try{
      await result(db.rpc('consulti_oferta',{p_codigo:codigo,p_revisao:revisao,p_preco:changes.preco,
        p_whatsapp:changes.whatsapp,p_ia:changes.ia}))
      setInitial({codigo,revisao:revisao+1,...changes})
      await cache.invalidateQueries({predicate:q=>q.queryKey[1]==='ofertas'})
      toast.success('Oferta atualizada.')
    }catch{toast.error('Não foi possível salvar. Atualize a página e confira os valores.')}
    finally{setBusy(false)}
  }
  return <form className="grid content-start gap-3 rounded-xl border border-border p-4" onSubmit={save}>
    <h2>{codigo} · {money(initial.preco)}</h2>
    <p className="text-sm">{codigo==='Essencial'?'Agenda, página pública, clientes, serviços, horários, financeiro e backup.':
      codigo==='Profissional'?'Tudo do Essencial, lavadores, comissões, planos de lavagem, Excel e WhatsApp.':
      'Tudo do Profissional, análise financeira, relatórios PDF, IA e suporte prioritário.'}</p>
    <label className="label">Mensalidade (R$)<input className="field" name="preco" type="number" required min="0" max="99999999.99" step="0.01" defaultValue={initial.preco}/></label>
    {(['whatsapp','ia'] as const).map(k=>(k==='ia'?codigo==='Premium':codigo!=='Essencial') &&
      <label key={k} className="label">{k==='ia'?'Solicitações de IA':'Notificações WhatsApp'} por mês
        <input className="field" name={k} type="number" min="0" max="2147483647" placeholder="Sem limite" defaultValue={initial[k]??''}/>
      </label>)}
    <button disabled={busy} className="btn secondary">Salvar {codigo}</button>
  </form>
}

export function Usage(){
  const id=useSession()?.user.id
  const profile=useCommercialProfile()
  const offers=useOffers()
  const usage=useQuery({queryKey:[id,'consumo'],refetchInterval:60000,
    queryFn:()=>result<{recurso:string;total:number}[]>(db.rpc('meu_consumo'))})
  const plan=offers.data?.find(o=>o.codigo===(profile.data?.plano_comercial??'Premium'))
  if(!plan||!profile.data) return null
  return <div className="space-y-1 text-sm">
    <strong>{profile.data.plano_comercial??(profile.data.plano==='trial'?'Premium durante o teste':'Acesso anterior preservado')}</strong>
    {plan.codigo==='Premium'&&<p>Suporte prioritário</p>}
    {(['whatsapp','ia'] as const).map(k=>(k==='ia'?plan.codigo==='Premium':plan.codigo!=='Essencial') &&
      <p key={k}>{k==='ia'?'IA':'WhatsApp'} neste mês · {usage.data?(usage.data.find(u=>u.recurso===k)?.total??0):'—'} / {plan[k]??'sem limite'}</p>)}
  </div>
}
