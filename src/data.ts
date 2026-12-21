import { createClient } from '@supabase/supabase-js'
import type { CSSProperties } from 'react'

// Captura o link de recuperação antes que o Supabase limpe o endereço.
export const recoveryLink = typeof location!=='undefined' && /(^#|&)type=recovery(&|$)/.test(location.hash)
export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
export const digits = (value: string) => value.replace(/\D/g, '')
export function formatBrazilianPhone(value:string) {
  const numbers=digits(value)
  const hasCountryCode=value.trimStart().startsWith('+55') ||
    (!value.trimStart().startsWith('(') && /^55\d{10,11}$/.test(numbers))
  const phone=(hasCountryCode ? numbers.slice(2) : numbers).slice(0,11)
  if (!phone) return ''
  if (phone.length<=2) return `(${phone}`
  const area=phone.slice(0,2)
  const number=phone.slice(2)
  const split=phone.length===11 ? 5 : 4
  return `(${area}) ${number.slice(0,split)}${number.length>split ? `-${number.slice(split)}` : ''}`
}
export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
export function brandThemeStyle(hex:string):CSSProperties {
  const value=hex.replace('#','')
  const red=parseInt(value.slice(0,2),16)/255
  const green=parseInt(value.slice(2,4),16)/255
  const blue=parseInt(value.slice(4,6),16)/255
  const max=Math.max(red,green,blue),min=Math.min(red,green,blue),lightness=(max+min)/2,delta=max-min
  const saturation=delta===0?0:delta/(1-Math.abs(2*lightness-1))
  let hue=0
  if(delta) hue=max===red?60*(((green-blue)/delta)%6):max===green?60*((blue-red)/delta+2):60*((red-green)/delta+4)
  if(hue<0) hue+=360
  const primary=`${Math.round(hue)} ${Math.round(saturation*100)}% ${Math.max(25,Math.min(48,Math.round(lightness*100-8)))}%`
  const foreground=lightness>0.62?'218 45% 13%':'0 0% 100%'
  return {'--primary':primary,'--ring':primary,'--accent':`${Math.round(hue)} ${Math.round(saturation*70)}% 91%`,'--accent-foreground':`${Math.round(hue)} ${Math.round(saturation*90)}% 23%`,'--primary-foreground':foreground} as CSSProperties
}
const hourNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
export const hours = (minutes: number) => hourNumber.format(minutes / 60)
export const maxServiceHours = 44
export const dateLabel = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
export const day = (value = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(value)
export const bookingTime = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Fortaleza', hour:'2-digit', minute:'2-digit' }).format(new Date(value))
export const slugify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)

export function whatsapp(number: string, message: string) {
  const phone = digits(number)
  return `https://wa.me/${phone.length <= 11 ? '55' + phone : phone}?text=${encodeURIComponent(message)}`
}

export const bookingStatusLabels:Record<string,string>={pendente:'Pendente',confirmado:'Confirmado',concluido:'Concluído',cancelado:'Cancelado'}

export function confirmationLink(row:Booking,businessName?:string) {
  const logistics=row.retirada_devolucao ? ` A retirada está prevista para ${dateLabel(row.reserva_inicio)} e a devolução até ${dateLabel(row.reserva_fim)}.` : ''
  return whatsapp(row.telefone,`Olá, ${row.cliente}! Tudo bem? Seu agendamento com ${businessName ?? 'nosso lava-jato'} está confirmado para ${dateLabel(row.inicio)} (horário de São Luís).${logistics} Ficamos felizes em atender você! Se precisar ajustar o horário, é só responder por aqui.`)
}

export async function result<T>(request: PromiseLike<{ data: unknown; error: unknown }>) {
  const { data, error } = await request
  if (error) throw error
  return data as T
}

export type Service = { id: string; nome: string; descricao: string; preco: number; minutos: number; ativo: boolean }
export type Area = { id: string; nome: string; ativo: boolean }
export type Plan = { id: string; nome: string; preco: number; lavagens: number; servico_id: string; ativo: boolean }
export type Business = { nome: string; telefone: string; slug: string; cor: string; logo_url?: string; confirmacao_automatica?: boolean }
type BookingPayment = {status:'pendente'|'parcial'|'pago'}
export type Booking = { inicio_original?: string|null; id: string; cliente: string; cliente_documento:string|null; placa_veiculo: string|null; modelo_veiculo: string|null; telefone: string; endereco: string; inicio: string; fim: string; reserva_inicio: string; reserva_fim: string; retirada_devolucao: boolean; endereco_devolucao: string|null; status: string; valor: number; servico_id: string; bairro_id: string; plano_id?: string; lavador_id?: string|null; confirmacao_origem:'automatica'|'manual'|'atendimento_manual'|null; confirmado_em:string|null; aceita_confirmacao_whatsapp: boolean; aceita_conclusao_whatsapp:boolean; conclusao_whatsapp_enviada_em:string|null; entrada_real:string|null; conclusao_real:string|null; bairros: { nome: string }; servicos: { nome: string; minutos: number }; cobrancas?:BookingPayment|BookingPayment[]|null }
export type Catalog = Pick<Business, 'nome'|'cor'|'logo_url'> & { whatsapp?:boolean; telefone?: string } & { servicos: Service[]; bairros: Area[]; planos: Plan[] }

export function availableBookingTimes(slug:string,serviceId:string,date:string,days=1,transport=false) {
  return result<{inicio:string}[]>(db.rpc('horarios_disponiveis',{p_slug:slug,p_servico:serviceId,p_data:date,p_dias:days,p_transporte:transport}))
}

