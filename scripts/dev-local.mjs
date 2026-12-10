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
    console.error('[AutoClean] A porta 5173 está ocupada por outro serviço.')
    process.exitCode=1
    break
  }
  try {
    const uptime=await runVite()
    failures=uptime>=60000 ? 0 : failures+1
  } catch(error) {
    console.error('[AutoClean] Falha ao iniciar o Vite.',error.message)
    failures++
  }
  if(stopping) break
  if(failures>=4) {
    console.error('[AutoClean] O Vite interrompeu várias vezes. Confira o erro acima.')
    process.exitCode=1
    break
  }
  console.log('[AutoClean] Reiniciando o servidor local.')
  await delay(1000)
}
