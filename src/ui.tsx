import { Component, useEffect, type ReactNode } from 'react'
import { CalendarDays, CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Brand({onLogout,disabled=false}:{onLogout?:()=>void;disabled?:boolean} = {}) {
  const className = 'inline-flex shrink-0 items-center gap-2 font-extrabold'
  const content = <><span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><CarFront size={21} aria-hidden/></span>AutoClean</>
  return onLogout ? <button type="button" className={className} onClick={onLogout} disabled={disabled} aria-label="AutoClean, sair da conta">{content}</button> :
    <Link to="/" className={className}>{content}</Link>
}

export function Page({title, description, children}: {title: string; description?: string; children: ReactNode}) {
  useEffect(() => {
    document.title = `${title} | AutoClean`
    document.querySelector('meta[name="description"]')?.setAttribute('content', description ?? `${title} na plataforma AutoClean Estética Automotiva.`)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content',document.title)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content',description ?? `AutoClean · ${title}`)
  }, [title,description])
  return <>{children}</>
}

export function Empty({title, text, children}: {title:string;text:string;children?:ReactNode}) {
  return <div className="card grid justify-items-center gap-2 text-center"><CalendarDays className="text-primary" aria-hidden/><h2>{title}</h2><p className="text-sm text-muted-foreground">{text}</p>{children}</div>
}

export function Skeleton() {
  return <div className="shell grid gap-3 py-8" aria-busy="true" aria-label="Carregando"><div className="h-12 w-48 animate-pulse rounded-xl bg-muted"/><div className="h-36 animate-pulse rounded-2xl bg-muted"/></div>
}

export class Boundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state = {failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  render() {
    return this.state.failed ? <main className="shell py-12"><Empty title="A página não abriu" text="Atualize a página para tentar novamente."><button className="btn" onClick={() => location.reload()}>Atualizar</button></Empty></main> : this.props.children
  }
}
