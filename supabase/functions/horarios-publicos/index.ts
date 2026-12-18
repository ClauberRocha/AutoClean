import { createClient } from 'npm:@supabase/supabase-js@2.89.0'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  const reply = (body: unknown, status = 200) => Response.json(body, { headers, status })
  if (req.method !== 'POST') return reply(null, 405)
  const body = await req.json().catch(() => null)
  if (typeof body?.slug !== 'string' || !body.slug || body.slug.length > 200) return reply(null, 400)
  const key = req.headers.get('apikey')
  const keys = Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}'))
  if (!key) return reply(null, 401)
  if (key !== Deno.env.get('SUPABASE_ANON_KEY') && !keys.includes(key)) {
    // Validate legacy keys against the project's public catalog before resolving the slug.
    if (!key.startsWith('eyJ')) return reply(null, 401)
    const client = createClient(Deno.env.get('SUPABASE_URL')!, key)
    const catalog = await client.rpc('catalogo_publico', { p_slug: body.slug })
    if (catalog.error || !catalog.data) return reply(null, 401)
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data, error } = await db.from('negocios').select('user_id').eq('slug', body.slug).maybeSingle()
  if (error || !data) return reply(null, error ? 500 : 404)
  const hours = await db.from('horarios_funcionamento')
    .select('dia_semana,aberto,abre_1,fecha_1,abre_2,fecha_2')
    .eq('user_id', data.user_id).order('dia_semana')
  return hours.error ? reply(null, 500) : reply(hours.data)
})
