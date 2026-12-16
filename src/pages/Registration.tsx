import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Users, UserRound } from 'lucide-react'
import { db, result } from '../data'
import { useSession } from '../session'
import { Empty, Page, Skeleton } from '../ui'
import { Washers } from './Business'

type Customer={cliente:string;telefone:string;placa_veiculo:string|null;modelo_veiculo:string|null}
export default function Registration(){
  const id=useSession()!.user.id
  const customers=useQuery({queryKey:[id,'clientes'],queryFn:async()=>{const rows=await result<Customer[]>(db.from('agendamentos').select('cliente,telefone,placa_veiculo,modelo_veiculo').order('created_at',{ascending:false}));const seen=new Set<string>();return rows.filter(row=>{const key=`${row.telefone}:${row.cliente}`;if(seen.has(key))return false;seen.add(key);return true})}})
  return <Page title="Cadastro"><h1 className="heading">Cadastro</h1><div className="grid gap-5 lg:grid-cols-2"><section className="space-y-3"><div className="flex items-center gap-2"><UserRound className="text-primary" aria-hidden/><h2 className="text-xl">Lavadores</h2></div><Washers/></section><section className="space-y-3"><div className="flex items-center gap-2"><Users className="text-primary" aria-hidden/><h2 className="text-xl">Clientes</h2></div>{customers.isPending?<Skeleton/>:customers.isError?<Empty title="Clientes indisponíveis" text="Não foi possível carregar os clientes."/>:!customers.data.length?<Empty title="Nenhum cliente cadastrado" text="Os clientes aparecerão após um agendamento."/>:<div className="card divide-y divide-border">{customers.data.map((item,index)=><div className="py-3 first:pt-0 last:pb-0" key={`${item.telefone}-${index}`}><strong>{item.cliente}</strong><p className="text-sm text-muted-foreground">{item.telefone}{item.placa_veiculo?` · ${item.placa_veiculo}`:''}{item.modelo_veiculo?` · ${item.modelo_veiculo}`:''}</p></div>)}</div>}<Link className="btn secondary" to="/app/agenda">Ver agenda completa</Link></section></div></Page>
}

