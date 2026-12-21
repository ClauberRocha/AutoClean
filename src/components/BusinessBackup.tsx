import { useRef, useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import { db } from '../data'

const tables = [
  'negocios', 'profiles', 'user_roles', 'horarios_funcionamento', 'bairros',
  'servicos', 'lavadores', 'clientes', 'planos', 'assinaturas',
  'pendencias_assinatura', 'agendamentos', 'cobrancas', 'recebimentos',
] as const
type TableName = typeof tables[number]
type RecordData = Record<string, unknown>

async function readTable(table: TableName, owner: string, subscriptions: Set<unknown>) {
  const rows: RecordData[] = []
  const keys = new Set<unknown>()
  const key = table === 'negocios' ? 'user_id' : table === 'horarios_funcionamento' ? 'dia_semana' : 'id'
  const ownerKey = table === 'profiles' ? 'id' : 'user_id'
  const pending = table === 'pendencias_assinatura'
  let expected: number | undefined
  do {
    // As pendências pertencem ao estabelecimento por meio da assinatura.
    const query = db.from(table).select(pending ? '*,assinaturas!inner(user_id)' : '*', {count:'exact'})
      .eq(pending ? 'assinaturas.user_id' : ownerKey, owner)
      .order(key).range(rows.length, rows.length + 249)
    const {data, error, count} = await query
    if (error || !data || count == null || (expected !== undefined && count !== expected)) {
      throw new Error('Não foi possível conferir os registros.')
    }
    expected = count
    for (const row of data as unknown as RecordData[]) {
      const belongs = pending
        ? (row.assinaturas as {user_id:string})?.user_id === owner && subscriptions.has(row.assinatura_id)
        : row[ownerKey] === owner
      if (!belongs || row[key] == null || keys.has(row[key])) throw new Error('Dados inconsistentes.')
      keys.add(row[key])
      if (pending) delete row.assinaturas
      rows.push(row)
    }
    if (!data.length && rows.length < expected) throw new Error('Consulta incompleta.')
  } while (rows.length < expected)
  if (rows.length !== expected || (table === 'negocios' && rows.length !== 1)) {
    throw new Error('Cópia incompleta.')
  }
  return rows
}

export function BusinessBackup({owner,slug}:{owner:string;slug:string}) {
  const [progress,setProgress] = useState<number|null>(null)
  const [message,setMessage] = useState('')
  const [failed,setFailed] = useState(false)
  const active = useRef(false)
  const busy = progress !== null

  async function download() {
    if (active.current) return
    active.current = true
    setProgress(0)
    setFailed(false)
    setMessage('')
    try {
      const started = new Date().toISOString()
      const records: Partial<Record<TableName,RecordData[]>> = {}
      const subscriptions = new Set<unknown>()
      for (const [index,table] of tables.entries()) {
        const rows = await readTable(table,owner,subscriptions)
        records[table] = rows
        if (table === 'assinaturas') rows.forEach(row=>subscriptions.add(row.id))
        setProgress(index+1)
      }
      const {data:{session}} = await db.auth.getSession()
      if (session?.user.id !== owner) throw new Error('Sessão alterada.')
      const date = new Date()
      const stamp = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Fortaleza',
        year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
      }).format(date).replace(/[ :]/g,'-')
      const name = 'AutoClean-backup-'+slug+'-'+stamp+'.json'
      const contents = JSON.stringify({
        formato:'autoclean-estabelecimento',versao:1,iniciado_em:started,
        finalizado_em:date.toISOString(),dados:records
      },null,2)
      const url = URL.createObjectURL(new Blob([contents],{type:'application/json;charset=utf-8'}))
      const link = document.createElement('a')
      link.href = url
      link.download = name
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(()=>URL.revokeObjectURL(url),60000)
      setMessage('Download solicitado. Procure o arquivo '+name+' na pasta Downloads do seu dispositivo.')
    } catch {
      setFailed(true)
      setMessage('Não foi possível concluir o backup. Confira sua conexão e tente novamente.')
    } finally {
      active.current = false
      setProgress(null)
    }
  }

  return <section className="card space-y-3" aria-labelledby="backup-title">
    <h2 id="backup-title">Backup dos meus dados</h2>
    <p className="text-sm">Baixe uma cópia dos cadastros, agendamentos, planos, dados financeiros e configurações do seu estabelecimento.</p>
    <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={download}>
      {busy ? <LoaderCircle className="animate-spin" size={18} aria-hidden/> : <Download size={18} aria-hidden/>}
      {busy ? 'Preparando backup…' : 'Baixar backup'}
    </button>
    <p className="text-sm text-muted-foreground">Guarde o arquivo JSON em local seguro. Ele contém dados pessoais e financeiros. Imagens não estão incluídas.</p>
    <div role="status" className={`break-words text-sm empty:hidden ${failed?'text-destructive':''}`}>
      {busy ? 'Verificando dados ('+progress+' de '+tables.length+')…' : message}
    </div>
  </section>
}
