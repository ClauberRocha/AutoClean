import { createClient } from 'npm:@supabase/supabase-js@2.89.0'

const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
}
const reply=(status:string,code=200)=>Response.json({status},{status:code,headers:cors})
const timeZone='America/Sao_Paulo'

// A API do WhatsApp exige o código do país; números nacionais (DDD + número) recebem 55.
const internationalPhone=(phone:string)=>{
  const digits=phone.replace(/\D/g,'')
  return digits.length<=11?`55${digits}`:digits
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS') return new Response(null,{headers:cors})
  if(request.method!=='POST') return reply('unavailable',405)
  const bearer=request.headers.get('Authorization')
  if(!bearer?.startsWith('Bearer ')) return reply('unauthorized',401)
  const body=await request.json().catch(()=>null)
  const id=body?.id
  if(typeof id!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) return reply('unavailable',400)

  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{
    auth:{persistSession:false,autoRefreshToken:false},
  })
  const {data:{user},error:authError}=await db.auth.getUser(bearer.slice(7))
  if(authError || !user) return reply('unauthorized',401)

  const token=Deno.env.get('WHATSAPP_ACCESS_TOKEN')
  const phoneId=Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
  const template=Deno.env.get('WHATSAPP_CONFIRMATION_TEMPLATE')
  const version=Deno.env.get('WHATSAPP_GRAPH_VERSION')
  if(!token || !phoneId || !/^\d+$/.test(phoneId) || !template || !version || !/^v\d+\.\d+$/.test(version)) return reply('unavailable')

  try {
    const {data:business,error:businessError}=await db.from('negocios').select('slug').eq('user_id',user.id).maybeSingle()
    if(businessError || !business?.slug) return reply('unavailable')
    const {data,error}=await db.rpc('reservar_envio_confirmacao',{p_id:id,p_dono:user.id,p_slug:business.slug})
    if(error || !data) return reply('unavailable')
    const booking=data as {telefone:string;inicio:string;estabelecimento:string}
    const start=new Date(booking.inicio)
    const values=[
      booking.estabelecimento.replace(/\s+/g,' ').trim(),
      new Intl.DateTimeFormat('pt-BR',{timeZone,dateStyle:'short'}).format(start),
      new Intl.DateTimeFormat('pt-BR',{timeZone,timeStyle:'short'}).format(start),
    ]
    const quota=await db.rpc('reservar_franquia',{p_conta:user.id,p_recurso:'whatsapp'})
    if(quota.error || !quota.data) return reply('unavailable')
    const response=await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`,{
      method:'POST',
      headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(7000),
      body:JSON.stringify({
        messaging_product:'whatsapp',to:internationalPhone(booking.telefone),type:'template',
        template:{name:template,language:{code:'pt_BR'},components:[
          {type:'body',parameters:values.map(text=>({type:'text',text}))},
        ]},
      }),
    })
    if(!response.ok || !(await response.json()).messages?.[0]?.id) return reply('unavailable')
    await db.from('agendamentos').update({confirmacao_whatsapp_enviada_em:new Date().toISOString()}).eq('id',id).eq('user_id',user.id)
    return reply('submitted')
  } catch {
    return reply('unavailable')
  }
})

