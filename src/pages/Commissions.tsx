import { useQuery } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table'
import { db, day, money, result } from '../data'
import { summarizeCommissions, type CommissionJob } from '../commission'
import { useSession } from '../session'
import { Skeleton } from '../ui'

type Washer = { id: string; nome: string; comissao: number; comissao_tipo: string; recebe_no_dia: boolean }

export function Commissions({start,end}:{start:string;end:string}) {
  const id=useSession()!.user.id
  const query=useQuery({
    queryKey:[id,'financeiro','comissoes',start,end],
    queryFn:async()=>{
      const next=format(addDays(parseISO(end),1),'yyyy-MM-dd')
      const [washers,jobs]=await Promise.all([
        result<Washer[]>(db.from('lavadores').select('id,nome,comissao,comissao_tipo,recebe_no_dia').eq('user_id',id).eq('ativo',true).order('nome')),
        result<(CommissionJob&{lavador_id:string|null})[]>(db.from('agendamentos').select('id,lavador_id,valor,inicio').eq('user_id',id).eq('status','concluido').not('lavador_id','is',null)
          .gte('inicio',`${start}T00:00:00-03:00`).lt('inicio',`${next}T00:00:00-03:00`)),
      ])
      return {washers,jobs:jobs as CommissionJob[]}
    },
  })
  if(query.isPending) return <Skeleton/>
  if(query.isError) return <p className="text-sm text-destructive">Não foi possível calcular as comissões.</p>
  const rows=summarizeCommissions(query.data.washers,query.data.jobs,day(),iso=>day(new Date(iso)))
  const sameDay=rows.filter(r=>r.washer.recebe_no_dia).reduce((s,r)=>s+r.today,0)
  const accrued=rows.reduce((s,r)=>s+(r.washer.recebe_no_dia?r.total-r.today:r.total),0)
  return <section className="space-y-3" aria-label="Comissões dos lavadores">
    <h2 className="text-xl">Comissões dos lavadores</h2>
    <p className="text-sm text-muted-foreground">Somente serviços concluídos. Percentual sobre o valor do serviço; valor fixo por serviço realizado. A pagar hoje: {money(sameDay)} · Acumulado a pagar: {money(accrued)}</p>
    <div className="card overflow-x-auto !p-0">
      <Table aria-label="Comissões por lavador">
        <TableHeader><TableRow>
          <TableHead scope="col">Lavador</TableHead><TableHead scope="col">Regra</TableHead><TableHead scope="col">Serviços</TableHead>
          <TableHead scope="col">Valor dos serviços</TableHead><TableHead scope="col">Comissão no período</TableHead><TableHead scope="col">Recebimento</TableHead><TableHead scope="col">A pagar hoje</TableHead>
        </TableRow></TableHeader>
        <TableBody>{rows.length?rows.map(({washer,services,base,total,today})=><TableRow key={washer.id}>
          <TableCell><strong>{washer.nome}</strong></TableCell>
          <TableCell className="whitespace-nowrap">{washer.comissao_tipo==='fixa'?`${money(Number(washer.comissao))} por serviço`:`${washer.comissao}% do serviço`}</TableCell>
          <TableCell>{services}</TableCell>
          <TableCell className="whitespace-nowrap">{money(base)}</TableCell>
          <TableCell className="whitespace-nowrap font-medium">{money(total)}</TableCell>
          <TableCell>{washer.recebe_no_dia?'No mesmo dia':'Acumulado'}</TableCell>
          <TableCell className="whitespace-nowrap">{washer.recebe_no_dia?money(today):'—'}</TableCell>
        </TableRow>):<TableRow><TableCell colSpan={7}>Nenhum lavador cadastrado.</TableCell></TableRow>}</TableBody>
      </Table>
    </div>
  </section>
}
