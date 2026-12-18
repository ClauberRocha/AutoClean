import { PDFDocument, StandardFonts, breakTextIntoLines, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib'

export async function embedReceiptLogo(pdf:PDFDocument,bytes?:Uint8Array) {
  if(!bytes?.length || bytes.length>2097152) return
  try {
    if(bytes[0]===0xff && bytes[1]===0xd8) return await pdf.embedJpg(bytes)
    if(bytes[0]!==0x89 || bytes[1]!==0x50 || bytes.length<24) return
    const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    if(header.getUint32(16)*header.getUint32(20)>4194304) return
    return await pdf.embedPng(bytes)
  } catch {
    return undefined
  }
}

export const receiptLogoSpace=78

export function drawReceiptLogo(page:PDFPage,logo:PDFImage) {
  const {width,height}=logo.scaleToFit(160,60)
  page.drawImage(logo,{x:38,y:page.getHeight()-34-height,width,height})
}

export type BookingReceipt = {
  id:string; estabelecimento:string; servico:string; inicio:string; valor:number; mensal:boolean; retirada_devolucao:boolean
  cliente?:string|null; placa_veiculo?:string|null; modelo_veiculo?:string|null
  retirada_endereco?:string|null; devolucao_endereco?:string|null; retirada_horario?:string|null; execucao_fim?:string|null; devolucao_horario?:string|null
  documento?:string|null; telefone?:string|null; bairro?:string|null; endereco?:string|null; confirmado?:boolean
}

const ink=rgb(0.09,0.16,0.25)
const blue=rgb(0.01,0.41,0.63)
const muted=rgb(0.3,0.38,0.47)
const timezone='America/Sao_Paulo'

function printable(value:string,font:PDFFont) {
  return Array.from(value.replace(/\s+/g,' ').trim(),char=>{
    try { font.encodeText(char); return char } catch { return '?' }
  }).join('')
}

export async function createBookingReceipt(receipt:BookingReceipt,logoBytes?:Uint8Array) {
  const pdf=await PDFDocument.create()
  pdf.setTitle('Comprovante de solicitação de agendamento')
  const regular=await pdf.embedFont(StandardFonts.Helvetica)
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
  const pageHeight=510+(receipt.placa_veiculo || receipt.modelo_veiculo ? 64 : 0)+(receipt.cliente?28:0)+(receipt.retirada_devolucao?92:0)
  const logo=await embedReceiptLogo(pdf,logoBytes)
  const page=pdf.addPage([450,pageHeight+(logo?receiptLogoSpace:0)])
  page.drawRectangle({x:0,y:page.getHeight()-11,width:450,height:11,color:blue})
  if(logo) drawReceiptLogo(page,logo)

  function write(text:string,y:number,size:number,font=regular,color=ink) {
    const lines=breakTextIntoLines(printable(text,font),[' '],374,line=>font.widthOfTextAtSize(line,size))
    for (const line of lines) {
      for (let start=0,end=1; start<line.length; end++) {
        if (end===line.length || font.widthOfTextAtSize(line.slice(start,end+1),size)>374) {
          page.drawText(line.slice(start,end),{x:38,y,size,font,color})
          y-=size+5
          start=end
        }
      }
    }
    return y
  }

  write('AUTOCLEAN',pageHeight-55,12,bold,blue)
  write('Comprovante de agendamento',pageHeight-90,23,bold)
  let y=write(receipt.estabelecimento,pageHeight-120,15,bold)
  if(receipt.cliente) y=write(`Cliente  ${receipt.cliente}`,y-7,13)
  if(receipt.documento) y=write(`CPF/CNPJ  ${receipt.documento}`,y-4,12)
  if(receipt.telefone) y=write(`WhatsApp  ${receipt.telefone}`,y-4,12)
  if(receipt.bairro) y=write(`Bairro  ${receipt.bairro}`,y-4,12)
  if(receipt.endereco) y=write(`Endereço  ${receipt.endereco}`,y-4,12)
  y=write(receipt.servico,y-12,12)-18
  page.drawLine({start:{x:38,y},end:{x:412,y},thickness:1,color:rgb(0.83,0.88,0.92)})
  const inicio=new Date(receipt.inicio)
  const date=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short'}).format(inicio)
  const time=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,timeStyle:'short'}).format(inicio)
  const amount=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(receipt.valor)
  y=write(`Data solicitada  ${date}`,y-25,14)
  y=write(`Horário solicitado  ${time} (São Luís, MA)`,y-5,14)
  y=write(receipt.retirada_devolucao?'Veículo: retirada e devolução pelo estabelecimento':'Veículo: o cliente leva ao estabelecimento',y-5,13)
  if(receipt.retirada_devolucao) {
    const fmt=(value:string)=>`${new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short'}).format(new Date(value))} ${new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,timeStyle:'short'}).format(new Date(value))}`
    y=write(`Retirar veículo: ${fmt(receipt.retirada_horario ?? receipt.inicio)} · ${receipt.retirada_endereco ?? ''}`,y-4,12)
    y=write(`Executar serviço: ${fmt(receipt.inicio)} até ${fmt(receipt.execucao_fim ?? receipt.inicio)}`,y-4,12)
    y=write(`Devolver veículo: ${fmt(receipt.devolucao_horario ?? receipt.execucao_fim ?? receipt.inicio)} · ${receipt.devolucao_endereco ?? receipt.retirada_endereco ?? ''}`,y-4,12)
  }
  if(receipt.placa_veiculo) y=write(`Placa  ${receipt.placa_veiculo}`,y-4,13)
  if(receipt.modelo_veiculo) y=write(`Marca e modelo  ${receipt.modelo_veiculo}`,y-4,13)
  y=write(`${receipt.mensal?'Valor do plano mensal':'Valor do serviço'}  ${amount}`,y-15,16,bold,blue)
  y=write('Seu pedido está aguardando aprovação.',y-17,12,bold)
  y=write('O comprovante registra a solicitação. O pagamento será combinado com o estabelecimento.',y-4,11,regular,muted)
  write(`Pedido ${receipt.id}`,y-10,9,regular,muted)
  return pdf.save()
}
