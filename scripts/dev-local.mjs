import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = fileURLToPath(new URL('../',import.meta.url))
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js',import.meta.url))
const url = 'http://127.0.0.1:5173/'
let stopping = false
let child

async function serverStatus() {
  try {
    const response=await fetch(url,{signal:AbortSignal.timeout(2000)})
    const isAutoClean=response.ok && response.headers.get('x-autoclean-dev')==='1'
    await response.body?.cancel()
    return isAutoClean ? 'autoclean' : 'occupied'
  } catch {
    return 'unreachable'
  }
}

function stop() {
  stopping=true
  child?.kill()
}
process.on('SIGINT',stop)
process.on('SIGTERM',stop)

async function runVite() {
  const running=spawn(process.execPath,[vite],{cwd:root,stdio:'inherit',windowsHide:true})
  child=running
  const started=Date.now()
  let failures=0
  let checking=false
  const check=setInterval(async()=>{
    if(stopping || checking || Date.now()-started<30000) return
    checking=true
    try {
      failures=await serverStatus()==='autoclean' ? 0 : failures+1
      if(failures>=3 && !stopping && running.exitCode===null && running.signalCode===null) {
        console.error('[AutoClean] Vite parou de responder. Reiniciando.')
        running.kill()
      }
    } finally { checking=false }
  },5000)
  try {
    await new Promise((resolve,reject)=>{
      running.once('exit',resolve)
      running.once('error',reject)
    })
    return Date.now()-started
  } finally {
    clearInterval(check)
    child=undefined
  }
}

let failures=0
while(!stopping) {
  const status=await serverStatus()
  if(stopping) break
  if(status==='autoclean') {
    console.log('[AutoClean] O servidor já está disponível na porta 5173.')
    break
  }
  if(status==='occupied') {
    console.error('[AutoClean] A porta 5173 está ocupada p…3119 tokens truncated…dardFonts.HelveticaBold)
  const pageHeight=510+(receipt.placa_veiculo || receipt.modelo_veiculo ? 64 : 0)+(receipt.cliente?28:0)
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
  y=write(receipt.servico,y-12,12)-18
  page.drawLine({start:{x:38,y},end:{x:412,y},thickness:1,color:rgb(0.83,0.88,0.92)})
  const inicio=new Date(receipt.inicio)
  const date=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short'}).format(inicio)
  const time=new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,timeStyle:'short'}).format(inicio)
  const amount=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(receipt.valor)
  y=write(`Data solicitada  ${date}`,y-25,14)
  y=write(`Horário solicitado  ${time} (São Luís, MA)`,y-5,14)
  y=write(receipt.retirada_devolucao?'Veículo: retirada e devolução pelo estabelecimento':'Veículo: o cliente leva ao estabelecimento',y-5,13)
  if(receipt.placa_veiculo) y=write(`Placa  ${receipt.placa_veiculo}`,y-4,13)
  if(receipt.modelo_veiculo) y=write(`Marca e modelo  ${receipt.modelo_veiculo}`,y-4,13)
  y=write(`${receipt.mensal?'Valor do plano mensal':'Valor do serviço'}  ${amount}`,y-15,16,bold,blue)
  y=write('Seu pedido está aguardando aprovação.',y-17,12,bold)
  y=write('O comprovante registra a solicitação. O pagamento será combinado com o estabelecimento.',y-4,11,regular,muted)
  write(`Pedido ${receipt.id}`,y-10,9,regular,muted)
  return pdf.save()
}
