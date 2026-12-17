import { db, money, result } from './data'

export const paymentStatusLabels={pendente:'Pendente',parcial:'Parcial',pago:'Pago'} as const
export const paymentMethods={pix:'Pix',credito:'Cartão de crédito',debito:'Débito',dinheiro:'Dinheiro',outro:'Outro',cartao:'Cartão'} as const
export type PaymentStatus=keyof typeof paymentStatusLabels
export type PaymentMethod=keyof typeof paymentMethods

export type Charge={
  id:string; agendamento_id:string; valor_servico:number; taxa:number; desconto:number
  valor_pago:number; total:number; saldo:number; status:PaymentStatus; updated_at:string
  agendamentos:{
    id:string; cliente:string; placa_veiculo:string|null; telefone:string; inicio:string; status:string
    plano_id:string|null; retirada_devolucao:boolean; servicos:{nome:string}; lavadores?:{nome:string;comissao:number;comissao_tipo:'percentual'|'fixa'}|null
  }
}

export type Payment={
  id:string; valor:number; forma:PaymentMethod; parcelas:number|null; saldo_apos:number; recebido_em:string
}

export function paymentMethodLabel(payment:Payment) {
  return payment.forma==='credito' && payment.parcelas
    ? creditPaymentLabel(Math.round(Number(payment.valor)*100),payment.parcelas)
    : paymentMethods[payment.forma]
}

export function creditInstallmentLimit(amountInCents:number) {
  return Math.min(Math.max(1,amountInCents),amountInCents>60000?6:3)
}

export function creditPaymentLabel(amountInCents:number,count:number) {
  const installmentInCents=Math.round(amountInCents/count)
  return `${paymentMethods.credito} - ${count}x de ${money(installmentInCents/100)}`
}

export const chargeColumns='id,agendamento_id,valor_servico,taxa,desconto,valor_pago,total,saldo,status,updated_at,agendamentos!inner(id,cliente,placa_veiculo,telefone,inicio,status,plano_id,retirada_devolucao,servicos!inner(nome),lavadores(nome,comissao,comissao_tipo))'
export const chargeKey=(userId:string,bookingId:string)=>[userId,'financeiro','cobranca',bookingId] as const
export function loadCharge(bookingId:string) {
  return result<Charge|null>(db.from('cobrancas').select(chargeColumns).eq('agendamento_id',bookingId).maybeSingle())
}
