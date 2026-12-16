import { UserRound } from 'lucide-react'
import { Page } from '../ui'
import { Washers } from './Business'
export default function Registration(){
  return <Page title="Cadastro"><h1 className="heading">Cadastro</h1><section className="space-y-3"><div className="flex items-center gap-2"><UserRound className="text-primary" aria-hidden/><h2 className="text-xl">Lavadores</h2></div><Washers/></section></Page>
}

