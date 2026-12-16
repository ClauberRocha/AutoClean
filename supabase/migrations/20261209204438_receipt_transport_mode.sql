create or replace function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb; retirada timestamptz; devolucao timestamptz;
begin
  comprovante := public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,p_whatsapp,p_confirmacao_whatsapp
  );
  if coalesce(p_transporte,false) then
    if p_inicio<=now()+interval '30 minutes' then
      raise exclusion_violation using message='O horário da retirada já passou.';
    end if;
    update public.agendamentos
    set retirada_devolucao=true,endereco_devolucao=nullif(trim(p_endereco_devolucao),'')
    where id=(comprovante->>'id')::uuid
    returning reserva_inicio,reserva_fim into retirada,devolucao;
    comprovante:=comprovante || jsonb_build_object('retirada',retirada,'devolucao',devolucao);
  end if;
  return comprovante || jsonb_build_object('retirada_devolucao',coalesce(p_transporte,false));
end $$;

create or replace function public.reservar_envio_comprovante(p_id uuid,p_slug text) returns jsonb
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  comprovante jsonb;
begin
  select a.* into pedido from public.agendamentos a…8182 tokens truncated…nconst reply=(status:string)=>Response.json({status},{headers:cors})

async function loadLogo(baseUrl:string,logoUrl?:string) {
  if(!logoUrl) return
  try {
    const {pathname}=new URL(logoUrl)
    if(!/^\/storage\/v1\/object\/public\/logos\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(png|jpeg|webp)$/i.test(pathname)) return
    const response=await fetch(new URL(pathname,baseUrl),{redirect:'error',signal:AbortSignal.timeout(3000)})
    if(!response.ok) return
    const bytes=new Uint8Array(await response.arrayBuffer())
    if(bytes.length>2097152) return
    if(!pathname.endsWith('.webp')) return bytes

    const {decode,getWebpInfo}=await import('npm:@stacksjs/ts-webp@0.1.7')
    const info=getWebpInfo(bytes)
    if(!info || info.hasAnimation || info.width*info.height>1048576) return
    const {width,height,data}=decode(bytes)
    const {default:{PNG}}=await import('npm:pngjs@7.0.0')
    const png=new PNG({width,height})
    png.data.set(data)
    return PNG.sync.write(png)
  } catch {
    return undefined
  }
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS') return new Response(null,{headers:cors})
  if(request.method!=='POST') return new Response(null,{status:405,headers:cors})
  const body=await request.json().catch(()=>null)
  if(typeof body?.id!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.id)) return reply('unavailable')
  const token=Deno.env.get('WHATSAPP_ACCESS_TOKEN')
  const phoneId=Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
  const template=Deno.env.get('WHATSAPP_RECEIPT_TEMPLATE')
  const slug=Deno.env.get('WHATSAPP_BOOKING_SLUG')
  const version=Deno.env.get('WHATSAPP_GRAPH_VERSION')
  if(!token || !phoneId || !/^\d+$/.test(phoneId) || !template || !slug || !version || !/^v\d+\.\d+$/.test(version)) return reply('unavailable')

  const baseUrl=Deno.env.get('SUPABASE_URL')!
  const db=createClient(baseUrl,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{
    auth:{persistSession:false,autoRefreshToken:false},
  })
  try {
    const {data,error}=await db.rpc('reservar_envio_comprovante',{p_id:body.id,p_slug:slug})
    if(error || !data) return reply('unavailable')
    const receipt=data as BookingReceipt & {telefone:string}
    const {data:business}=await db.from('negocios').select('logo_url').eq('slug',slug).maybeSingle()
    const bytes=await createBookingReceipt(receipt,await loadLogo(baseUrl,business?.logo_url))
    const filename=`comprovante-${receipt.id.slice(0,8)}.pdf`
    const file=new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
    const media=new FormData()
    media.set('messaging_product','whatsapp')
    media.set('type','application/pdf')
    media.set('file',file,filename)
    const url=`https://graph.facebook.com/${version}/${phoneId}`
    const headers={Authorization:`Bearer ${token}`}
    const uploaded=await fetch(`${url}/media`,{method:'POST',headers,body:media,signal:AbortSignal.timeout(7000)})
    if(!uploaded.ok) return reply('unavailable')
    const {id:mediaId}=await uploaded.json()
    if(!mediaId) return reply('unavailable')
    const sent=await fetch(`${url}/messages`,{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},signal:AbortSignal.timeout(7000),
      body:JSON.stringify({
        messaging_product:'whatsapp',to:receipt.telefone,type:'template',
        template:{name:template,language:{code:'pt_BR'},components:[
          {type:'header',parameters:[{type:'document',document:{id:mediaId,filename}}]},
        ]},
      }),
    })
    if(!sent.ok || !(await sent.json()).messages?.[0]?.id) return reply('unavailable')
    await db.from('agendamentos').update({comprovante_whatsapp_enviado_em:new Date().toISOString()}).eq('id',receipt.id)
    return reply('submitted')
  } catch {
    return reply('unavailable')
  }
})
