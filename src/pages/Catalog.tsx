import { useFeatures } from '../session'
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '../components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { db, digits, hours, maxServiceHours, money, result, type Service, type Area, type Plan } from '../data'
import { useSession } from '../session'
import { Empty, Page, Skeleton } from '../ui'

type Kind = 'servicos'|'bairros'|'planos'
type Item = Service|Area|Plan
const labels = {servicos:'Serviços',bairros:'Bairros',planos:'Planos mensais'}
const nome = z.string().trim().min(2,'Informe pelo menos dois caracteres.').max(100)
const maxPrice = 99999999.99
const preco = z.coerce.number().min(0.01,'Informe um preço maior que zero.').max(maxPrice)
const durationHours = z.string().trim()
  .regex(/^\d+(?:[,.]\d{1,3})?$/, 'Informe a duração em horas, como 1,5.')
  .refine(value => {
    const duration = Number(value.replace(',', '.'))
    return duration>=0.083 && duration<=maxServiceHours
  }, `Informe uma duração entre 0,083 e ${maxServiceHours} horas.`)
const schemas = {
  servicos:z.object({nome,descricao:z.string().trim().max(500,'Use até 500 caracteres.').default(''),preco,horas:durationHours}),
  bairros:z.object({nome}),
  planos:z.object({nome,preco,lavagens:z.coerce.number().int().min(1).max(12),servico_id:z.string().uuid()}),
}
type Values = {nome:string;descricao?:string;preco?:number;horas?:string;lavagens?:number;servico_id?:string}

export function CatalogPage() {
  const features=useFeatures()
  const id=useSession()!.user.id
  const cache=useQueryClient()
  const [params]=useSearchParams()
  const [tab,setKind]=useState<Kind>(()=>params.get('secao')==='planos'?'planos':'servicos')
  const [editing,setEditing]=useState<Item|null>()
  const kind=tab==='planos'&&!features.pro?'servicos':tab
  const items=useQuery({queryKey:[id,kind],queryFn:()=>result<Item[]>(db.from(kind).select('*').order('nome'))})
  const services=useQuery({queryKey:[id,'servicos'],queryFn:()=>result<Service[]>(db.from('servicos').select('*').order('nome')),enabled:kind==='planos'})
  async function refresh() {
    await Promise.all([cache.invalidateQueries({queryKey:[id,kind]}),cache.invalidateQueries({queryKey:['public']})])
  }
  async function toggle(item:Item) {
    try {
      await result(db.from(kind).update({ativo:!item.ativo}).eq('id',item.id).select('id').single())
      await refresh()
      toast.success(item.ativo?'Item retirado do catálogo público.':'Item publicado.')
    } catch { toast.error('Não foi possível atualizar a publicação.') }
  }
  const ready = kind!=='planos' || !!services.data?.length
  return <Page title="Catálogo"><div className="space-y-2"><h1 className="heading">Catálogo</h1><p className="text-muted-foreground">Defina o que você atende, em quais bairros e por quanto.</p></div>
    <Tabs value={kind} onValueChange={value=>{setKind(value as Kind);setEditing(undefined)}}>
      <TabsList aria-label="Seções do catálogo" className="h-auto max-w-full flex-wrap justify-start">
        {(Object.keys(labels) as Kind[]).filter(k=>features.pro||k!=='planos').map(k=><TabsTrigger key={k} value={k}>{labels[k]}</TabsTrigger>)}
      </TabsList>
    </Tabs>
    {items.isPending || (kind==='planos' && services.isPending) ? <Skeleton/> : items.isError || (kind==='planos' && services.isError) ?
      <Empty title="Catálogo indisponível" text="Tente recarregar a seção."><button className="btn" onClick={()=>{void items.refetch();if(kind==='planos') void services.refetch()}}>Recarregar</button></Empty> :
      <>
        {ready && editing!==undefined && <Editor key={editing?.id ?? kind} kind={kind} item={editing} services={services.data ?? []} close={()=>setEditing(undefined)} refresh={refresh}/>}
        {items.data.length ? <section className="card space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2>{labels[kind]}</h2>{ready && <button className="btn" onClick={()=>setEditing(null)}>Adicionar</button>}</div>
          <ul className="divide-y divide-border">{items.data.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 break-words"><h3>{item.nome}</h3>
              {'descricao' in item && item.descricao && <p className="whitespace-pre-wrap text-sm">{item.descricao}</p>}
              <p className="text-sm text-muted-foreground">{item.ativo?'Ativo':'Oculto'}{'preco' in item && ` · ${money(item.preco)}`}{'minutos' in item && ` · ${hours(item.minutos)} h`}{'lavagens' in item && ` por mês · ${item.lavagens} lavagens`}</p></div>
            <div className="flex flex-wrap gap-2"><button className="btn secondary" onClick={()=>setEditing(item)}>Editar</button><button className="btn secondary" onClick={()=>void toggle(item)}>{item.ativo?'Ocultar':'Publicar'}</button></div>
          </li>)}</ul></section> :
          <Empty title={`Sem ${labels[kind].toLowerCase()} cadastrados`} text={ready?'Adicione um item para configurar seu catálogo.':'Cadastre um serviço para associar ao plano.'}><button className="btn" onClick={()=>ready?setEditing(null):setKind('servicos')}>{ready?'Adicionar':'Cadastrar serviço'}</button></Empty>}
      </>}
  </Page>
}

function Editor({kind,item,services,close,refresh}:{kind:Kind;item:Item|null;services:Service[];close:()=>void;refresh:()=>Promise<void>}) {
  const features=useFeatures()
  const defaultValues=item && 'minutos' in item ? {...item,horas:hours(item.minutos)} : item ?? {nome:''}
  const {register,control,handleSubmit,getValues,setValue,formState:{errors,isSubmitting}}=useForm<Values>({resolver:zodResolver(schemas[kind]),defaultValues})
  const [generating,setGenerating]=useState(false)
  async function propose() {
    const servico=getValues('servico_id')
    if (!servico) { toast.error('Escolha o serviço do plano.'); return }
    setGenerating(true)
    try {
      const suggestion=await result<{nome:string;preco:number;lavagens:number}>(db.functions.invoke('ai-generate',{body:{tipo:'plano',servico}}))
      setValue('nome',suggestion.nome,{shouldValidate:true})
      setValue('preco',suggestion.preco,{shouldValidate:true})
      setValue('lavagens',suggestion.lavagens,{shouldValidate:true})
      toast.success('Sugestão aplicada ao formulário. Revise os campos antes de salvar.')
    } catch { toast.error('Não foi possível gerar uma sugestão. Você pode preencher o plano diretamente.') }
    finally { setGenerating(false) }
  }
  async function save(values:Values) {
    try {
      const table=db.from(kind)
      const {horas,...fields}=values
      const payload=horas === undefined ? fields : {...fields,minutos:Math.round(Number(horas.replace(',', '.'))*60)}
      await result((item ? table.update(payload).eq('id',item.id) : table.insert(payload)).select('id').single())
      await refresh()
      toast.success('Item salvo no catálogo.')
      close()
    } catch(error) {
      toast.error((error as {code?:string}).code==='23505'?'Já existe um item com esse nome.':'Não foi possível salvar. Confira os dados informados.')
    }
  }
  return <Sheet open onOpenChange={open=>{if(!open) close()}}><SheetContent className="overflow-y-auto"><form className="grid gap-3" onSubmit={handleSubmit(save)}>
    <SheetTitle>{item?'Editar item':'Adicionar item'}</SheetTitle><SheetDescription>Preencha os dados do catálogo público.</SheetDescription>
    <label className="label">Nome<input autoFocus required className="field" {...register('nome')}/><span className="text-destructive">{errors.nome?.message}</span></label>
    {kind==='servicos' && <label className="label">Descrição<textarea className="field" rows={3} maxLength={500} placeholder="Ex.: lavagem externa, aspiração interna e limpeza dos vidros." {...register('descricao')}/><span className="text-sm font-normal text-muted-foreground">Opcional. Até 500 caracteres.</span><span className="block text-destructive">{errors.descricao?.message}</span></label>}
    {kind==='servicos' && <div className="label">
      <label htmlFor="service-price">Preço (R$)</label>
      <Controller control={control} name="preco" render={({field})=><input
        id="service-price" className="field" required inputMode="numeric" placeholder={money(0)}
        name={field.name} ref={field.ref} onBlur={field.onBlur}
        value={field.value ? money(field.value) : ''}
        aria-invalid={!!errors.preco} aria-describedby={errors.preco ? 'service-price-error' : undefined}
        onChange={event=>{
          const price=Number(digits(event.target.value))/100
          if(price<=maxPrice) field.onChange(price)
        }}
      />}/>
      {errors.preco && <span id="service-price-error" className="text-destructive">{errors.preco.message}</span>}
    </div>}
    {kind==='planos' && <label className="label">Preço mensal (R$)<input required className="field" type="number" min=".01" step=".01" {...register('preco')}/></label>}
    {kind==='servicos' && <label className="label">Duração média (horas)<input required className="field" inputMode="decimal" placeholder="Ex.: 1,5" {...register('horas')}/><span className="text-destructive">{errors.horas?.message}</span></label>}
    {kind==='planos' && <>
      <div className="label"><label htmlFor="plano-servico">Serviço</label>
        <Controller control={control} name="servico_id" render={({field})=><Select value={field.value ?? ''} onValueChange={field.onChange}>
          <SelectTrigger id="plano-servico" className="field flex"><SelectValue placeholder="Selecione"/></SelectTrigger>
          <SelectContent>{services.map(s=><SelectItem key={s.id} value={s.id}>{s.nome}{!s.ativo?' (oculto)':''}</SelectItem>)}</SelectContent>
        </Select>}/>
      </div>
      {features.premium && <button type="button" className="btn secondary justify-self-start" onClick={propose} disabled={generating || isSubmitting}>Sugerir plano com IA</button>}<label className="label">Lavagens fixas por mês<input required className="field" type="number" min="1" max="12" {...register('lavagens')}/></label>
    </>}
    {Object.keys(errors).length>0 && <p role="alert" className="text-destructive">Confira o nome, a faixa de valores e os campos obrigatórios.</p>}
    <div className="flex flex-wrap gap-2"><button className="btn" disabled={isSubmitting || generating}>Salvar</button><button type="button" className="btn secondary" onClick={close}>Cancelar</button></div>
  </form></SheetContent></Sheet>
}
