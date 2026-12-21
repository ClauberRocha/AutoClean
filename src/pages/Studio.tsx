import { useFeatures } from '../session'
import { BusinessBackup } from '../components/BusinessBackup'
import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Link, Navigate, NavLink, useLocation } from 'react-router-dom'
import { CalendarDays, Gauge, LogOut, Map, Moon, QrCode, Settings, Store, Sun, Wallet, ClipboardList, Menu, X } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { day, brandThemeStyle, db, result } from '../data'
import { useAdmin, useCommercialProfile, useBusiness, useSession } from '../session'
import { Brand, Empty, Skeleton } from '../ui'
import { Onboarding, SettingsPage } from './Business'
import { CatalogPage } from './Catalog'
import { Subscriptions } from './Subscriptions'
import { Agenda, Dashboard } from './Operations'
import Finance from './Finance'
import Registration from './Registration'

const nav = [
  ['/app', 'Visão geral', Gauge], ['/app/agenda', 'Agenda', CalendarDays],
  ['/app/catalogo', 'Catálogo', Store], ['/app/cadastro', 'Cadastro', ClipboardList], ['/app/rota', 'Roteiro', Map], ['/app/financeiro', 'Financeiro', Wallet], ['/app/assinaturas', 'Assinaturas', Wallet],
  ['/configuracoes', 'Configurações', Settings],
] as const

function WorkspaceNav({vertical=false,close}:{vertical?:boolean;close?:()=>void}) {
  const features=useFeatures()
  return <nav aria-label="Área de trabalho" className={vertical?'flex flex-col gap-2':'shell flex flex-wrap gap-1 pb-3'}>
    {nav.filter(([to])=>features.pro||!['/app/assinaturas','/app/cadastro'].includes(to)).map(([to,label,Icon])=><NavLink key={to} to={to} end onClick={close}
      className={({isActive})=>`btn ${vertical?'justify-start':''} ${isActive?'':'secondary'}`}>
      <Icon size={16} aria-hidden/>{label}
    </NavLink>)}
  </nav>
}

function SettingsMenu({color}:{color:string}) {
  const [open,setOpen]=useState(false)
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="btn secondary size-11 p-0" aria-expanded={open}
      aria-controls="settings-menu" aria-label={open?'Fechar menu':'Abrir menu'}>
      {open?<X aria-hidden/>:<Menu aria-hidden/>}
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="settings-shade fixed inset-0 z-50 bg-black/45"/>
      <Dialog.Content id="settings-menu" aria-describedby={undefined} style={brandThemeStyle(color)}
        className="settings-menu fixed inset-y-0 left-0 z-50 w-full overflow-y-auto bg-card px-4 shadow-xl md:w-80">
        <div className="flex min-h-16 items-center gap-3">
          <Dialog.Close className="btn secondary size-11 p-0" aria-label="Fechar menu"
            aria-expanded={open} aria-controls="settings-menu"><X aria-hidden/></Dialog.Close>
          <Dialog.Title className="text-lg">Menu</Dialog.Title>
        </div>
        <WorkspaceNav vertical close={()=>setOpen(false)}/>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export default function Studio() {
  const session = useSession()
  const business = useBusiness()
  const cache = useQueryClient()
  const profile=useCommercialProfile()
  const features=useFeatures()
  const admin=useAdmin()
  const { pathname } = useLocation()
  const [leaving,setLeaving] = useState(false)
  const {resolvedTheme,setTheme} = useTheme()
  const dark = resolvedTheme === 'dark'

  async function logout() {
    setLeaving(true)
    try {
      const {error} = await db.auth.signOut({scope:'global'})
      if (error) throw error
      cache.clear()
      toast.success('Sessões encerradas em todos os dispositivos.')
      window.location.replace('/login')
    } catch {
      toast.error('Não foi possível encerrar a sessão. Tente novamente.')
    } finally {
      setLeaving(false)
    }
  }

  if (session === undefined) return <Skeleton/>
  if (!session) return <Navigate to="/login" replace/>
  if (business.isPending) return <Skeleton/>
  if (business.isError) return <main className="shell py-8"><Empty title="Falha ao abrir seu estabelecimento" text="Tente carregar os dados novamente."><button className="btn" onClick={() => void business.refetch()}>Tentar novamente</button></Empty></main>
  if (!business.data && admin.isPending) return <Skeleton/>
  if (!business.data && admin.data && pathname!=='/onboarding') return <Navigate to="/app/admin" replace/>
  if (!business.data) return pathname === '/onboarding' ? <Onboarding/> : <Navigate to="/onboarding" replace/>
  if (pathname === '/onboarding') return <Navigate to="/app" replace/>
  const trialEnds=profile.data?.plano==='trial' ? new Date(profile.data.trial_ends_at) : undefined
  const trialDays=trialEnds ? Math.max(0,Math.ceil((trialEnds.getTime()-Date.now())/86400000)) : undefined
  if (profile.isError) return <main className="shell py-8"><Empty title="Não foi possível verificar seu plano" text="Recarregue a página para consultar o período de teste."><button className="btn" onClick={()=>void profile.refetch()}>Tentar novamente</button></Empty></main>
  if (profile.isPending) return <Skeleton/>
  const adminLink=admin.data && <Link className="btn secondary" to="/app/admin">Administração Consulti</Link>
  const expired=trialEnds?trialEnds.getTime()<=Date.now():
    !!profile.data.assinatura_ate && profile.data.assinatura_ate<day()
  if (profile.data.suspensa || expired) return <main className="shell grid min-h-screen place-items-center py-8">
    <div className="max-w-xl space-y-4">
      <section className="card space-y-4">
        <h1 className="heading">{profile.data.suspensa?'Acesso suspenso':trialEnds?'Seu período de teste expirou':'Sua assinatura venceu'}</h1>
        <p>Entre em contato com a Consulti para regularizar o acesso. Seus dados continuam disponíveis para backup.</p>
        <div className="flex flex-wrap gap-2">{adminLink}<a className="btn" href="mailto:suporte@consulti.slz.br?subject=Ativar%20plano%20AutoClean">Falar com o suporte</a>
          <button className="btn secondary" onClick={logout}>Sair</button></div>
      </section>
      <BusinessBackup owner={session.user.id} slug={business.data.slug}/>
    </div>
  </main>
  const settings=pathname==='/configuracoes'
  const publicUrl=`${location.origin}/${business.data.slug}/agendar`
  const qrUrl=`https://api.qrserver.com/v1/create-qr-code/?size=420x420&format=png&data=${encodeURIComponent(publicUrl)}`
  return <div style={brandThemeStyle(business.data.cor)}>
    <header className="border-b border-border bg-card">
      <div className="shell flex min-h-16 flex-wrap items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-3">
          {settings && <SettingsMenu color={business.data.cor}/>}
          <Brand onLogout={logout} disabled={leaving}/>
        </div>
        <div className="flex flex-wrap gap-2">
          {adminLink}
          <button type="button" className="btn secondary" onClick={()=>setTheme(dark?'light':'dark')}>
            {dark?<Sun size={16} aria-hidden/>:<Moon size={16} aria-hidden/>}{dark?'Modo claro':'Modo escuro'}
          </button>
          <Link className="btn secondary" to={`/${business.data.slug}/agendar`} target="_blank" rel="noopener">Ver página pública</Link>
          <button type="button" className="btn secondary" onClick={logout} disabled={leaving}><LogOut size={16} aria-hidden/>{leaving?'Saindo…':'Sair'}</button>
        </div>
      </div>
      {!settings && <WorkspaceNav/>}
    </header>
    <main className="shell space-y-5 py-6 sm:py-9">
      {trialDays!==undefined && <section role="status" className="card border-amber-300 bg-amber-50 text-amber-950"><strong>{trialDays===1?'Resta 1 dia do seu teste grátis':`Restam ${trialDays} dias do seu teste grátis`}</strong><p className="mt-1 text-sm">Aproveite para configurar seu catálogo e testar os agendamentos. Após o término, será necessário ativar um plano.</p></section>}
      {pathname === '/app' && <section className="card flex flex-wrap items-center gap-5">
        <img src={qrUrl} alt="QR Code do catálogo público" className="size-40 rounded-xl border border-border bg-white p-2"/>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2"><QrCode className="text-primary" aria-hidden/><h2 className="text-xl">QR Code do catálogo</h2></div>
          <p className="text-sm text-muted-foreground">Deixe este código no balcão para o cliente abrir o catálogo e solicitar uma lavagem ou plano mensal.</p>
          <p className="break-all text-sm font-medium">{publicUrl}</p>
          <div className="flex flex-wrap gap-2">
            <a className="btn secondary" href={qrUrl} download="qrcode-autoclean.png">Baixar QR Code</a>
            <button type="button" className="btn secondary" onClick={()=>{void navigator.clipboard?.writeText(publicUrl);toast.success('Link do catálogo copiado.')}}>Copiar link</button>
          </div>
        </div>
      </section>}
      {pathname === '/app' ? <Dashboard business={business.data}/> :
        pathname === '/app/catalogo' ? <CatalogPage/> :
        features.pro && pathname === '/app/cadastro' ? <Registration/> :
        pathname === '/app/agenda' ? <Agenda key="agenda" businessName={business.data.nome} businessSlug={business.data.slug} logoUrl={business.data.logo_url} confirmacaoAutomatica={business.data.confirmacao_automatica}/> :
        pathname === '/app/rota' ? <Agenda key="rota" route/> :
        pathname === '/app/financeiro' ? <Finance color={business.data.cor} businessName={business.data.nome} logoUrl={business.data.logo_url}/> :
        features.pro && pathname === '/app/assinaturas' ? <Subscriptions openPayment={()=>undefined}/> :
        pathname === '/configuracoes' ? <SettingsPage business={business.data}/> :
        <Empty title="Página indisponível" text="Volte à visão geral para continuar."><Link className="btn" to="/app">Visão geral</Link></Empty>}
    </main>
  </div>
}

