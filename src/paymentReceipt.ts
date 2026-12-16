import { PDFDocument, StandardFonts, breakTextIntoLines, rgb, type PDFFont } from 'pdf-lib'
import { dateLabel, money } from './data'
import { paymentMethodLabel, type Charge, type Payment } from './payments'
import { drawReceiptLogo, embedReceiptLogo, receiptLogoSpace } from '../supabase/functions/whatsapp-receipt/receipt'

function encodable(value:string,font:PDFFont) {
  return Array.from(value.replace(/\s+/g,' ').trim(),char=>{
    try {font.encodeText(char);return char} catch{return '?'}
  }).join('')
}

export async function createPaymentReceipt(business:string,charge:Charge,payment:Payment,logoBytes?:Uint8Array) {
  const pdf=await PDFDocument.create()
  pdf.setTitle('Comprovante de pagamento')
  const regular=await pdf.embedFont(StandardFonts.Helvetica)
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
  const logo=await embedReceiptLogo(pdf,logoBytes)
  const page=pdf.addPage([450,560+(logo?receiptLogoSpace:0)])
  const blue=rgb(0.01,0.41,0.63)
  const ink=rgb(0.09,0.16,0.25)
  const muted=rgb(0.3,0.38,0.47)
  page.drawRectangle({x:0,y:page.getHeight()-11,width:450,height:11,color:blue})
  if(logo) drawReceiptLogo(page,logo)
  let y=509
  function write(value:string,size:number,font=regular,color=ink) {
    for(const line of breakTextIntoLines(encodable(value,font),[' ','-'],374,text=>font.widthOfTextAtSize(text,size))) {
      for(let start=0,end=1;start<line.length;end++) {
        if(end===line.length || font.widthOfTextAtSize(line.slice(start,end+1),size)>374) {
          page.drawText(line.slice(start,end),{x:38,y,size,font,color})
          y-=size+6
          start=end
        }
      }
    }
  }
  const booking=charge.agendamentos
  write('AUTOCLEAN',12,bold,blue)
  y-=10
  write('Comprovante de pagamento',23,bold)
  write(business,15,bold)
  y-=12
  write(`Cliente  ${booking.cliente}`,12)
  if(booking.placa_veiculo) write(`Placa do veículo  ${booking.placa_veiculo}`,12)
  write(`${booking.plano_id?'Mensalidade · ':''}${booking.servicos.nome}`,12)
  write(`Data do atendimento  ${dateLabel(booking.inicio)}`,12)
  y-=7
  page.drawLine({start:{x:38,y},end:{x:412,y},thickness:1,color:rgb(0.83,0.88,0.92)})
  y-=24
  write(`Valor recebido  ${money(Number(payment.valor))}`,18,bold,blue)
  write(`Forma de pagamento  ${paymentMethodLabel(payment)}`,12)
  write(`Recebido em  ${dateLabel(payment.recebido_em)}`,12)
  y-=13
  write(`Pedido ${booking.id}`,9,regular,muted)
  write(`Recebimento ${payment.id}`,9,regular,muted)
  return pdf.save()
}
