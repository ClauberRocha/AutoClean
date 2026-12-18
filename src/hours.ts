export type Hours = {
  dia_semana:number
  aberto:boolean
  abre_1:string|null
  fecha_1:string|null
  abre_2:string|null
  fecha_2:string|null
}
export const days=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']
export const weekday=(date:string)=>new Date(date+'T12:00:00Z').getUTCDay()
const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3,5))

export function fits(rows:Hours[],date:string,time:string,duration:number){
  const row=rows.find(r=>r.dia_semana===weekday(date))
  if(!row?.aberto) return false
  const start=minutes(time)
  return [[row.abre_1,row.fecha_1],[row.abre_2,row.fecha_2]].some(([a,b])=>
    a && b && start>=minutes(a) && start+duration<=minutes(b))
}

const clock=(t:string)=>t.slice(0,2)+'h'+(t.slice(3,5)==='00'?'':t.slice(3,5))
export function scheduleLabel(rows:Hours[]){
  const labels=days.map((_,i)=>{
    const r=rows.find(row=>row.dia_semana===i)
    if(!r?.aberto || !r.abre_1 || !r.fecha_1) return ''
    return clock(r.abre_1)+'–'+clock(r.fecha_1)+(r.abre_2 && r.fecha_2?' e '+clock(r.abre_2)+'–'+clock(r.fecha_2):'')
  })
  const short=(i:number)=>days[i%7].slice(0,3)
  if(labels.every(x=>x===labels[0])) return labels[0]?'Todos os dias · '+labels[0]:'Estabelecimento fechado'
  const start=labels.findIndex((x,i)=>x!==labels[(i+6)%7])
  const groups:string[]=[]
  for(let i=start;i<start+7;i++){
    const first=i
    while(labels[i%7]===labels[(i+1)%7]) i++
    if(labels[i%7]) groups.push(short(first)+(i===first?'':' a '+short(i))+' · '+labels[i%7])
  }
  return groups.join(' | ')
}
