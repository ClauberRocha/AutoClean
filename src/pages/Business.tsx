import { Usage } from './Offers'
import { BusinessBackup } from '../components/BusinessBackup'
import { HoursSettings } from '../components/HoursSettings'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Ban, Eye, EyeOff, Pencil, Trash2 } from 'lucide-react'
import { db, digits, money, formatBrazilianPhone, result, slugify, whatsapp, dateLabel, type Business } from '../data'
import { isLogoFile, logoFileError, logoFormats, uploadBusinessLogo } from '../businessLogo'
import { useCommercialProfile, useSession } from '../session'
import { Brand, Page, Skeleton } from '../ui'

const schema = z.object({
  nome:z.string().trim().min(2,'Informe o nome do estabelecimento.').max(100),
  telefone:z.string().transform(digits).pipe(z.string().regex(/^(55)?[1-9][0-9]{9,10}$/,'Informe o WhatsApp com DDD.')),
  slug:z.string().refine(v=>/^[a-z0-9][a-z0-9-]{2,59}$/.test(v) && !['app','login','signup','onboarding','configuracoes','termos','privacidade'].includes(v),'Use um endereço válido e disponível.'),
  cor:z.string().regex(/^#[a-fA-F0-9]{6}$/),
  confirmacao_automatica:z.boolean().default(false),
})
type Values = z.infer<typeof schema>

export function Onboarding() { return <BusinessEditor/> }

export function SettingsPage({business}:{business:Business}) {
  const session = useSession()
  const id = session!.user.id
  const profile=useCommercialProfile()
  const publicUrl = `${location.origin}/${business.slug}/agendar`
  async function copy() {
    try { await navigator.clipboard.writeText(publicUrl); toast.success('Link copiado.') }
    catch { toast.error('Copie o endereço exibido no campo.') }
  }
  return <Page title="Configurações"><h1 className="heading">Configurações</h1>
    <BusinessEditor business={business}/>
    <HoursSettings key={id} id={id}/>
    <BusinessBackup key={'backup-'+id} owner={id} slug={business.slug}/>
    <section className="card space-y-4"><h2>Integrações</h2>
      <label className="label">Link público<input className="field" readOnly value={publicUrl}/></label>
      <div className="flex flex-wrap gap-2"><button className="btn" onClick={copy}>Copiar link</button>
        <a className="btn secondary" target="_blank" rel="noopener noreferrer" href={whatsapp(business.telefone,`Agende sua lavagem em ${publicUrl}`)}>Abrir WhatsApp</a></div>
    </section>
    <section className="card space-y-3"><h2>Conta e plano</h2><Usage/><p className="break-all">{session!.user.email}</p>
      {profile.isPending ? <Skeleton/> : profile.isError ? <button className="btn secondary" onClick={()=>void profile.refetch()}>Recarregar plano</button> : <p>{profile.data.plano==='trial' ? `Teste grátis até ${dateLabel(profile.data.trial_ends_at)}` : `Plano ${profile.data.plano} · até ${profile.data.assinatura_ate?.split('-').reverse().join('/')??'prazo indeterminado'}`}{profile.data.mensalidade!=null && ' · '+money(profile.data.mensalidade)+'/mês'}</p>}
    </section></Page>
}

export function Washers() {
  const id=useSession()!.user.id
  const cache=useQueryClient()
  const [name,setName]=useState(''),[phone,setPhone]=useState(''),[commission,setCommission]=useState(''),[commissionType,setCommissionType]=useState<'percentual'|'fixa'>('percentual'),[sameDay,setSameDay]=useState(true),[editing,setEditing]=useState<string>(),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[pending,setPending]=useState<{item:{id:string;nome:string;telefone:string;comissao:number;comissao_tipo:string;recebe_no_dia:boolean};operation:'editar'|'desabilitar'|'excluir'}>()
  const query=useQuery({queryKey:[id,'lavadores'],queryFn:()=>result<{id:string;nome:string;telefone:string;comissao:number;comissao_tipo:string;recebe_no_dia:boolean}[]>(db.from('lavadores').select('id,nome,telefone,comissao,comissao_tipo,recebe_no_dia').eq('user_id',id).eq('ativo',true).order('nome'))})
  async function add(event:FormEvent){event.preventDefault();const normalized=digits(phone);if(!/^([1-9][0-9])?[1-9][0-9]{9,10}$/.test(normalized)){toast.error('Informe um telefone brasileiro válido com DDD.');return}if(/^([0-9])\1+$/.test(normalized)){toast.error('Informe um telefone real, sem sequência repetida.');return}try{const payload={nome:name.trim(),telefone:normalized,comissao:Number(commission)||0,comissao_tipo:commissionType,recebe_no_dia:sameDay};if(editing) await result(db.from('lavadores').update(payload).eq('id',editing).eq('user_id',id));else await result(db.from('lavadores').insert({user_id:id,...payload}));setName('');setPhone('');setCommission('');setSameDay(true);setEditing(undefined);await cache.invalidateQueries({queryKey:[id,'lavadores']});toast.success(editing?'Lavador atualizado.':'Lavador cadastrado.')}catch(error){toast.error((error as {code?:string}).code==='42P01'?'A tabela de lavadores ainda não foi criada no Supabase. Execute a migration 20261216120000_lavadores.sql.':(error as {code?:string}).code==='23514'?'Informe um telefone válido, sem sequência repetida.':'Não foi possível cadastrar o lavador. Verifique os dados e tente novamente.')}}
  async function secure(item:{id:string;nome:string;telefone:string;comissao:number;comissao_tipo:string;recebe_no_dia:boolean},operation:'editar'|'desabilitar'|'excluir') { setPassword(''); setShowPassword(false); setPending({item,operation}) }
  async function confirmSecure() { if(!pending || !password) return; const {item,operation}=pending; const user=(await db.auth.getUser()).data.user; if(!user?.email){toast.error('Não foi possível validar sua sessão. Entre novamente.');return} const {error}=await db.auth.signInWithPassword({email:user.email,password}); if(error){toast.error('Senha incorreta. A ação não foi realizada.');return} if(operation==='excluir' && !window.confirm(`Excluir definitivamente ${item.nome}?`)) return; try { if(operation==='editar'){setEditing(item.id);setName(item.nome);setPhone(formatBrazilianPhone(item.telefone));setCommission(String(item.comissao));setCommissionType(item.comissao_tipo as 'percentual'|'fixa');setSameDay(item.recebe_no_dia);setPending(undefined);setPassword('');toast.success('Lavador carregado para edição.')} else {const request=operation==='desabilitar' ? db.from('lavadores').update({ativo:false}).eq('id',item.id).eq('user_id',id).select('id').single() : db.from('lavadores').delete().eq('id',item.id).eq('user_id',id).select('id').single();await result(request);await cache.invalidateQueries({queryKey:[id,'lavadores']});setPending(undefined);setPassword('');toast.success(operation==='desabilitar'?'Lavador desabilitado.':'Lavador excluído.')} } catch {toast.error('Não foi possível concluir a ação. Verifique sua senha e tente novamente.')} }
  return <section className="card space-y-4"><h2>Lavadores</h2><form className="grid gap-3 sm:grid-cols-5" onSubmit={add}><label className="label">Nome<input className="field" required value={name} onChange={e=>setName(e.target.value)}/></label><label className="label">Telefone<input className="field" required inputMode="tel" autoComplete="tel-national" placeholder="(XX) XXXXX-XXXX" value={phone} onChange={e=>setPhone(formatBrazilianPhone(e.target.value.replace(/[^0-9+() -]/g,'')))}/></label><label className="label">Tipo<select className="field" value={commissionType} onChange={e=>setCommissionType(e.target.value as 'percentual'|'fixa')}><option value="percentual">Percentual (%)</option><option value="fixa">Valor fixo (R$)</option></select></label><label className="label">Comissão<input className="field" type="number" min="0" step="0.01" required value={commission} onChange={e=>setCommission(e.target.value)}/></label><label className="label">Recebimento<select className="field" value={sameDay?'dia':'acumulado'} onChange={e=>setSameDay(e.target.value==='dia')}><option value="dia">No mesmo dia</option><option value="acumulado">Acumulado</option></select></label><button className="btn sm:col-span-5">{editing?'Salvar edição':'Cadastrar lavador'}</button></form>{query.data?.map(item=><div key={item.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="mr-auto">{item.nome} · {formatBrazilianPhone(item.telefone)} · Comissão {item.comissao_tipo==='fixa'?'R$ ':''}{item.comissao}{item.comissao_tipo==='percentual'?'%':''} · {item.recebe_no_dia?'Recebe no mesmo dia':'Recebe acumulado'}</span><button type="button" className="btn secondary size-9 p-0" title="Editar" aria-label={`Editar ${item.nome}`} onClick={()=>void secure(item,'editar')}><Pencil size={15}/></button><button type="button" className="btn secondary size-9 p-0" title="Desabilitar" aria-label={`Desabilitar ${item.nome}`} onClick={()=>void secure(item,'desabilitar')}><Ban size={15}/></button><button type="button" className="btn secondary size-9 p-0" title="Excluir" aria-label={`Excluir ${item.nome}`} onClick={()=>void secure(item,'excluir')}><Trash2 size={15}/></button></div>)}{pending && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><form className="card w-full max-w-md space-y-4" onSubmit={e=>{e.preventDefault();void confirmSecure()}}><h3>Confirme sua senha</h3><p className="text-sm">Digite a senha para {pending.operation} este lavador.</p><div className="relative"><input className="field pr-10" autoFocus required type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Senha de login"/><button type="button" className="absolute right-2 top-1/2 -translate-y-1/2" aria-label={showPassword?'Ocultar senha':'Mostrar senha'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div><div className="flex justify-end gap-2"><button type="button" className="btn secondary" onClick={()=>setPending(undefined)}>Cancelar</button><button className="btn">Confirmar</button></div></form></div>}</section>
}

function BusinessEditor({business}:{business?:Business}) {
  const [step,setStep] = useState(0)
  const [logo,setLogo] = useState<File>()
  const id = useSession()!.user.id
  const query = useQueryClient()
  const navigate = useNavigate()
  const {register,setValue,trigger,handleSubmit,formState:{errors,isSubmitting}}=useForm<Values>({
    resolver:zodResolver(schema),defaultValues:business ?? {nome:'',telefone:'',cor:'#0369a1',slug:'',confirmacao_automatica:false},
  })
  const onboarding = !business
  function selectLogo(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]
    if (!file) { setLogo(undefined); return }
    if (!isLogoFile(file)) {
      event.target.value=''; setLogo(undefined); toast.error(logoFileError); return
    }
    setLogo(file)
  }
  async function endInvalidSession() {
    await db.auth.signOut({scope:'local'})
    toast.error('Sua sessão não é mais válida. Entre novamente ou crie uma conta para concluir o cadastro.')
    navigate('/login',{replace:true})
  }
  async function save(values:Values) {
    let uploaded:string|undefined
    try {
      const {data:{user},error:authError} = await db.auth.getUser()
      if (authError && ![400,401,403,404].includes(authError.status ?? 0)) {
        toast.error('Não foi possível verificar sua sessão. Confira a conexão e tente novamente.')
        return
      }
      if (authError || user?.id !== id) {
        await endInvalidSession()
        return
      }
      let logo_url=business?.logo_url
      if (logo) {
        const {path,url}=await uploadBusinessLogo(id,logo)
        uploaded=path
        logo_url=url
      }
      const saved=await result<Business>(db.from('negocios').upsert({...values,logo_url,user_id:id}).select().single())
      query.setQueryData([id,'negocios'],saved)
      await query.invalidateQueries({queryKey:['public']})
      toast.success('Estabelecimento salvo.')
      if (onboarding) navigate('/app',{replace:true})
    } catch (error) {
      if (uploaded) await db.storage.from('logos').remove([uploaded]).catch(()=>{})
      const code=(error as {code?:string}).code
      if (code==='23503') {
        await endInvalidSession()
        return
      }
      toast.error(code==='23505'?'Esse link já está em uso. Escolha outro endereço.':'Não foi possível salvar o perfil do estabelecimento.')
    }
  }
  async function next() {
    if (step===0 && !await trigger(['nome','telefone'])) return
    if (step===1 && !await trigger(['slug','cor'])) return
    setStep(step+1)
  }
  const editor=<form className="card grid gap-4" onSubmit={event=>{if(onboarding && step<2){event.preventDefault();void next()}else{void handleSubmit(save)(event)}}}>
    <h2>{onboarding ? ['Perfil do estabelecimento','Identidade e link','Primeiro passo'][step] : 'Perfil do estabelecimento'}</h2>
    {(!onboarding || step===0) && <>
      <label className="label">Nome<input className="field" {...register('nome',{onChange:event=>{if(onboarding) setValue('slug',slugify(event.target.value))}})}/><span className="text-destructive">{errors.nome?.message}</span></label>
      <label className="label">WhatsApp<input className="field" type="tel" {...register('telefone')}/><span className="text-destructive">{errors.telefone?.message}</span></label>
    </>}
    {(!onboarding || step===1) && <>
      <label className="label">Endereço do catálogo<input className="field" {...register('slug')}/><span className="text-destructive">{errors.slug?.message}</span></label>
      <label className="label">Cor da marca<input className="field max-w-24" type="color" {...register('cor')}/></label>
      <label className="label">Logotipo<input className="field" type="file" accept={logoFormats} onChange={selectLogo}/>{logo && <span>{logo.name}</span>}</label>
      {!onboarding && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-primary" {...register('confirmacao_automatica')}/><span><strong>Confirmar agendamentos automaticamente</strong><span className="block text-muted-foreground">Pedidos com horário disponível entram confirmados imediatamente.</span></span></label>}
    </>}
    {onboarding && step===2 && <p>Conclua o cadastro e abra o catálogo para adicionar seu primeiro serviço e bairro. Assim, os clientes já podem enviar pedidos pelo seu link.</p>}
    {step===2 && errors.slug && <p role="alert" className="text-destructive">{errors.slug.message}</p>}
    <div className="flex flex-wrap gap-2">
      {onboarding && step>0 && <button type="button" className="btn secondary" onClick={()=>setStep(step-1)}>Voltar</button>}
      <button className="btn" disabled={isSubmitting}>{onboarding ? (step<2 ? 'Continuar' : 'Concluir cadastro') : 'Salvar alterações'}</button>
    </div>
  </form>
  return onboarding ? <Page title="Configure seu lava-jato"><main className="shell max-w-xl space-y-5 py-8"><Brand/><h1 className="heading">Configure seu lava-jato</h1><progress className="w-full accent-primary" max={3} value={step+1} aria-label={`Etapa ${step+1} de 3`}/>{editor}<Link className="text-sm underline" to="/privacidade">Privacidade</Link></main></Page> : editor
}
