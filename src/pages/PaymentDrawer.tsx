import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../components/ui/sheet'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { MoneyInput } from '../components/MoneyInput'
import { db, day, dateLabel, money, result, whatsapp } from '../data'
import { chargeKey, creditInstallmentLimit, creditPaymentLabel, loadCharge, paymentMethodLabel, paymentMethods, paymentStatusLabels, type Charge, type Payment, type PaymentMethod } from '../payments'
import { loadReceiptLogo } from '../receiptLogo'
import { useSession } from '../session'
import { Empty, Skeleton } from '../ui'

export function PaymentDrawer({bookingId,businessName,logoUrl,close}:{bookingId:string;businessName:string;logoUrl?:string;close:()=>void}) {
  const user=useSession()!.user.id
  const query=useQuery({queryKey:chargeKey(user,bookingId),queryFn:()=>loadCharge(bookingId)})
  return <Sheet open onOpenChange={open=>{if(!open) close()}}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
      <SheetTitle>Recebimento</SheetTitle>
      <SheetDescription className="mb-4">Confira a cobrança e registre o valor recebido.</SheetDescription>
      {query.isPending?<Skeleton/>:query.isError?
        <Empty title="Não foi possível abrir a cobrança" text="Confira a conexão e tente novamente."><button type="button" className="btn" onClick={()=>void query.refetch()}>Recarregar</button></Empty>:
      query.data?<ChargeForm key={query.data.updated_at} charge={query.data} businessName={businessName} logoUrl={logoUrl} close={close}/>:
        <Empty title="Cobrança indisponível" text="A cobrança aparece quando o pedido com valor é confirmado."/>}
    </SheetContent>
  </Sheet>
}

const cents=(value:number)=>Math.round(Number(value)*100)
const display=(value:number)=>money(value/100)

function downloadReceipt(file:File) {
  const url=URL.createObjectURL(file)
  const link=document.createElement('a')
  link.href=url
  link.download=file.name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

function ChargeForm({charge,businessName,logoUrl,close}:{charge:Charge;businessName:string;logoUrl?:string;close:()=>void}) {
  const user=useSession()!.user.id
  const cache=useQueryClient()
  const booking=charge.agendamentos
  const [fee,setFee]=useState(cents(charge.taxa))
  const [discount,setDiscount]=useState(cents(charge.desconto))
  const [amount,setAmount]=useState(cents(charge.saldo))
  const [method,setMethod]=useState<PaymentMethod|''>('')
  const [installments,setInstallments]=useState(1)
  const [saving,setSaving]=useState(false)
  const [downloading,setDownloading]=useState<string>()
  const [receiptToShare,setReceiptToShare]=useState<File>()
  const lastOperation=useRef<{key:string;id:string}>()
  const items=useQuery({
    queryKey:[user,'financeiro','recebimentos',charge.id],
    queryFn:()=>result<Payment[]>(db.from('recebimentos').select('id,valor,forma,parcelas,saldo_apos,recebido_em')
      .eq('cobranca_id',charge.id).order('recebido_em',{ascending:false})),
  })
  const base=cents(charge.valor_servico)
  const paid=cents(charge.valor_pago)
  const total=base+fee-discount
  const balance=total-paid
  const editable=['confirmado','concluido'].includes(booking.status)
  const adjusted=fee!==cents(charge.taxa) || discount!==cents(charge.desconto)
  const adjustmentsValid=balance>=0 && fee<=9999999999 && discount<=9999999999
  const credit=method==='credito'
  const limit=creditInstallmentLimit(amount)
  const installmentsValid=!credit || (installments>=1 && installments<=limit)
  const payable=editable && adjustmentsValid && amount>0 && amount<=balance && !!method && installmentsValid

  function updateAmount(value:number) {
    setAmount(value)
    setInstallments(current=>Math.min(current,creditInstallmentLimit(value)))
  }

  async function save(registerPayment:boolean) {
    if(saving || !editable || !adjustmentsValid || (registerPayment && !payable)) return
    setSaving(true)
    const key=JSON.stringify([fee,discount,amount,method,credit?installments:null])
    if(registerPayment && lastOperation.current?.key!==key) lastOperation.current={key,id:crypto.randomUUID()}
    try {
      await result(db.rpc('atualizar_recebimento',{
        p_cobranca:charge.id,p_versao:charge.updated_at,p_taxa:fee/100,p_desconto:discount/100,
        p_valor:registerPayment?amount/100:null,p_forma:registerPayment?method:null,
        p_operacao:registerPayment?lastOperation.current!.id:null,
        p_parcelas:registerPayment && credit?installments:null,
      }))
      lastOperation.current=undefined
      await Promise.all([cache.invalidateQueries({queryKey:[user,'financeiro']}),cache.invalidateQueries({queryKey:[user,'agenda']})])
      toast.success(registerPayment?'Recebimento registrado.':'Ajustes da cobrança salvos.')
    } catch(error) {
      if((error as {code?:string}).code==='40001') {
        await cache.invalidateQueries({queryKey:[user,'financeiro']})
        toast.error('A cobrança foi atualizada em outra tela. Revise os valores antes de continuar.')
      } else toast.error('Não foi possível salvar. Confira os valores ou tente novamente.')
    } finally {setSaving(false)}
  }

  async function prepareReceipt(payment:Payment,forWhatsApp=false) {
    setDownloading(payment.id)
    try {
      const {createPaymentReceipt}=await import('../paymentReceipt')
      let bytes:Uint8Array
      try {
        bytes=await createPaymentReceipt(businessName,charge,payment,await loadReceiptLogo(logoUrl))
      } catch {
        // A logo inválida ou inacessível não pode impedir a emissão do comprovante.
        bytes=await createPaymentReceipt(businessName,charge,payment)
      }
      const date=day(new Date(payment.recebido_em)).split('-').reverse().join('-')
      const firstName=booking.cliente.trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}\p{N}'-]/gu,'').slice(0,80)
      const file=new File([new Uint8Array(bytes)],`pagamento-${date}-${firstName || 'cliente'}.pdf`,{type:'application/pdf'})
      if(forWhatsApp) setReceiptToShare(file)
      else downloadReceipt(file)
    } catch {
      toast.error('Não foi possível gerar o comprovante de pagamento.')
    } finally {setDownloading(undefined)}
  }

  const canShareReceipt=receiptToShare && typeof navigator.share==='function' && navigator.canShare?.({files:[receiptToShare]})

  async function shareReceipt(file:File) {
    try {
      await navigator.share({files:[file]})
      setReceiptToShare(undefined)
    } catch(error) {
      if(!(error instanceof DOMException && error.name==='AbortError')) {
        toast.error('Use Baixar PDF e abrir conversa para anexar o comprovante no WhatsApp.')
      }
    }
  }

  return <div className="space-y-5">
    <section className="space-y-2 rounded-xl bg-muted p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3>{booking.cliente}</h3><strong className={`text-sm ${charge.status==='pendente'?'text-destructive':''}`}>{paymentStatusLabels[charge.status]}</strong></div>
      <p className="text-sm">{booking.plano_id?'Mensalidade · ':''}{booking.servicos.nome}</p>
      <p className="text-sm text-muted-foreground">{dateLabel(booking.inicio)}{booking.placa_veiculo?` · ${booking.placa_veiculo}`:''}</p>
      {!editable && <p className="text-sm text-muted-foreground">Este pedido foi cancelado. Os recebimentos já registrados continuam disponíveis.</p>}
    </section>
    <section className="space-y-3">
      <h3>Valor da cobrança</h3>
      {editable && <div className="grid gap-3 sm:grid-cols-2">
        {booking.retirada_devolucao && <MoneyInput label="Taxa de retirada e devolução" value={fee} onChange={setFee} disabled={saving}/>}
        <MoneyInput label="Desconto" value={discount} onChange={setDiscount} disabled={saving}/>
      </div>}
      <dl className="grid grid-cols-[1fr_auto] gap-2 text-sm">
        <dt>{booking.plano_id?'Valor da mensalidade':'Valor do serviço'}</dt><dd>{display(base)}</dd>
        {!!fee && <><dt>Taxa de retirada e devolução</dt><dd>{display(fee)}</dd></>}
        {!!discount && <><dt>Desconto</dt><dd>− {display(discount)}</dd></>}
        <dt>Total</dt><dd className="font-semibold">{display(total)}</dd>
        <dt>Já recebido</dt><dd>{display(paid)}</dd>
        <dt className="font-semibold">Saldo a receber</dt><dd className="font-bold">{display(balance)}</dd>
      </dl>
      {!adjustmentsValid && <p role="alert" className="text-sm text-destructive">Confira os ajustes. O total deve cobrir o valor já recebido.</p>}
      {editable && adjusted && <button type="button" className="btn secondary" disabled={saving || !adjustmentsValid} onClick={()=>void save(false)}>Salvar ajustes</button>}
    </section>
    {editable && balance>0 && <form className="space-y-3 border-t border-border pt-4" onSubmit={event=>{event.preventDefault();void save(true)}}>
      <h3>Registrar pagamento</h3>
      <MoneyInput label="Valor recebido" value={amount} onChange={updateAmount} disabled={saving}/>
      <button type="button" className="btn secondary" disabled={saving || amount===balance} onClick={()=>updateAmount(balance)}>Usar saldo total</button>
      <label className="label">Forma de pagamento
        <select aria-label="Forma de pagamento" className="field" value={method} required disabled={saving} onChange={event=>setMethod(event.target.value as PaymentMethod|'')}>
          <option value="">Selecione</option>
          {Object.entries(paymentMethods).filter(([key])=>key!=='cartao').map(([key,label])=><option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      {credit && <div className="space-y-2">
        <label className="label">Número de parcelas
          <select aria-label="Número de parcelas" className="field" value={installments}
            onChange={event=>setInstallments(Number(event.target.value))} disabled={saving || amount<=0}>
            {Array.from({length:limit},(_,index)=>index+1).map(count=><option key={count} value={count}>{count===1?'1x à vista':`${count}x`}</option>)}
          </select>
        </label>
        {amount>0 && <p className="rounded-xl bg-muted p-3 text-sm" aria-live="polite">
          <strong>Forma de pagamento</strong> {creditPaymentLabel(amount,installments)}
        </p>}
      </div>}
      {amount>balance && <p role="alert" className="text-sm text-destructive">O valor recebido não pode ultrapassar o saldo.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn" disabled={saving || !payable}>Confirmar recebimento</button>
        {adjusted ? <p className="text-sm text-muted-foreground">Salve os ajustes antes de solicitar pagamento.</p> :
          <a className="btn secondary" target="_blank" rel="noopener noreferrer"
            href={whatsapp(booking.telefone,`Olá, ${booking.cliente}! O saldo a pagar de ${booking.plano_id?'sua mensalidade':'seu atendimento'} é ${money(Number(charge.saldo))}. Podemos combinar o pagamento por aqui?`)}>Solicitar pagamento pelo WhatsApp</a>}
      </div>
    </form>}
    <section className="space-y-3 border-t border-border pt-4">
      <h3>Comprovantes de pagamento</h3>
      {items.isPending?<Skeleton/>:items.isError?<button type="button" className="btn secondary" onClick={()=>void items.refetch()}>Recarregar comprovantes</button>:
        !items.data.length?<p className="text-sm text-muted-foreground">Nenhum pagamento registrado.</p>:
        <ul className="divide-y divide-border">{items.data.map(payment=><li className="flex flex-wrap items-center justify-between gap-2 py-2" key={payment.id}>
          <div><strong>{money(Number(payment.valor))} · {paymentMethodLabel(payment)}</strong><p className="text-sm text-muted-foreground">{dateLabel(payment.recebido_em)}</p></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn secondary" disabled={!!downloading} onClick={()=>void prepareReceipt(payment)}><Download size={16} aria-hidden/>Baixar PDF</button>
            <button type="button" className="btn !bg-green-200 !text-green-950" disabled={!!downloading}
              onClick={()=>void prepareReceipt(payment,true)}>
              <MessageCircle size={16} aria-hidden/>Enviar via WhatsApp
            </button>
          </div>
        </li>)}</ul>}
    </section>
    {receiptToShare && <Dialog open onOpenChange={open=>{if(!open) setReceiptToShare(undefined)}}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <DialogTitle>Enviar comprovante pelo WhatsApp</DialogTitle>
        <DialogDescription>
          {canShareReceipt
            ? `Ao compartilhar o PDF, escolha WhatsApp e selecione ${booking.cliente} (${booking.telefone}).`
            : 'Baixe o PDF e abra a conversa do cliente. No WhatsApp, use a opção de anexar um documento para enviar o comprovante.'}
        </DialogDescription>
        <div className="flex flex-wrap gap-2">
          {canShareReceipt && <button type="button" className="btn !bg-green-200 !text-green-950" onClick={()=>void shareReceipt(receiptToShare)}>Compartilhar PDF</button>}
          <a className="btn secondary" target="_blank" rel="noopener noreferrer" onClick={()=>downloadReceipt(receiptToShare)}
            href={whatsapp(booking.telefone,`Olá, ${booking.cliente}! Segue o comprovante do seu pagamento na ${businessName}. Obrigado pela preferência!`)}>
            Baixar PDF e abrir conversa
          </a>
        </div>
      </DialogContent>
    </Dialog>}
    <div className="border-t border-border pt-4"><button type="button" className="btn secondary w-full" onClick={close}>Voltar para a agenda</button></div>
  </div>
}
