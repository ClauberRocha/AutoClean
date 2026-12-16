import { CalendarDays, MapPinned, Repeat2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand, Page } from '../ui'

const steps = [
  {icon:MapPinned,title:'Defina onde atende',text:'Cadastre serviços, preços, duração e os bairros de São Luís cobertos pela sua equipe.'},
  {icon:CalendarDays,title:'Receba pedidos pelo link',text:'O cliente escolhe uma lavagem avulsa ou um plano mensal e informa o melhor horário.'},
  {icon:Repeat2,title:'Organize a rota do dia',text:'Agrupe os atendimentos por bairro e acompanhe confirmações e lavagens concluídas.'},
]
export default function Home() {
  return <Page title="Consulti Software" description="Organize a agenda de lavagem em São Luís por bairro e ofereça planos mensais.">
    <header className="border-b border-border bg-card"><nav className="shell flex min-h-20 flex-wrap items-center justify-between gap-2 py-3"><Link to="/" className="inline-flex shrink-0 items-center gap-3 text-xl font-extrabold"><img src="/logo-consulti.jpg" alt="Consulti Software" className="size-12 rounded-xl object-cover"/><span>Consulti Software</span></Link><div className="flex items-center gap-3"><Link className="text-base font-semibold" to="/login">Entrar</Link><Link className="btn text-base" to="/signup">Teste grátis</Link></div></nav></header>
    <main>
      <section className="bg-foreground text-background"><div className="shell grid items-center gap-8 py-14 sm:py-20 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5"><p className="text-sm font-semibold text-accent">São Luís, MA · Atendimento das 08h às 18h</p><h1 className="max-w-2xl text-4xl font-extrabold leading-tight sm:text-6xl">Mais lavagens. Menos tempo no trânsito.</h1><p className="max-w-xl text-lg opacity-90">Organize os atendimentos por bairro, receba pedidos em um único link e ofereça planos mensais aos seus clientes.</p><Link className="btn" to="/signup">Começar 15 dias grátis</Link><p className="text-sm opacity-80">Sem cartão de crédito</p></div>
        <div className="card space-y-4 text-card-foreground"><div className="flex items-center gap-3 border-b border-border pb-4"><span className="rounded-xl bg-accent p-3 text-accent-foreground"><MapPinned/></span><div><h2 className="text-xl">Agenda por bairro</h2><p className="text-sm text-muted-foreground">Exemplo de roteiro em São Luís</p></div></div>
          {[['08h00','Renascença','Lavagem completa'],['10h00','São Francisco','Lavagem avulsa'],['14h00','Calhau','Plano mensal']].map(([hour,area,service])=><div key={area} className="grid grid-cols-[auto_1fr] gap-3 rounded-xl bg-muted p-3"><span className="font-semibold text-primary">{hour}</span><div><p className="font-semibold">{area}</p><p className="text-sm text-muted-foreground">{service}</p></div></div>)}
        </div>
      </div></section>
      <section className="shell py-14"><h2 className="heading mb-6">Como funciona</h2><div className="grid gap-4 md:grid-cols-3">{steps.map(({icon:Icon,title,text})=><article className="card space-y-3" key={title}><Icon className="text-primary"/><h3 className="text-xl">{title}</h3><p className="text-muted-foreground">{text}</p></article>)}</div></section>
      <section className="shell pb-14"><h2 className="heading mb-6">O que muda na rotina</h2><div className="grid gap-4 md:grid-cols-3">{['Consigo combinar lavagens próximas no mesmo turno.','O cliente já me manda o bairro e o horário pelo link.','Os planos mensais ajudam a prever a agenda.'].map(quote=><figure className="card" key={quote}><blockquote>“{quote}”</blockquote><figcaption className="mt-3 text-sm text-muted-foreground">Depoimento ilustrativo</figcaption></figure>)}</div></section>
      <section className="shell pb-14"><div className="card space-y-4 bg-accent text-accent-foreground"><h2 className="heading">Planos de R$ 99 a R$ 179 por mês</h2><p>Experimente a agenda, o catálogo público e os planos de lavagem por 15 dias, sem cartão.</p><Link className="btn" to="/signup">Criar minha conta</Link></div></section>
    </main>
    <footer className="border-t border-border"><div className="shell flex flex-wrap items-center gap-5 py-6"><Link to="/" className="inline-flex items-center gap-2 text-lg font-extrabold"><img src="/logo-consulti.jpg" alt="" className="size-9 rounded-lg object-cover"/>Consulti Software</Link><Link to="/privacidade">Privacidade</Link><Link to="/termos">Termos</Link></div></footer>
  </Page>
}
