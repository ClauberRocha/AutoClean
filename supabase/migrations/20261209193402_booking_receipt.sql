alter table public.agendamentos
  add column aceita_comprovante_whatsapp boolean not null default false,
  add column comprovante_whatsapp_tentado_em timestamptz,
  add column comprovante_whatsapp_enviado_em timestamptz;

create index agendamentos_comprovante_recente on public.agendamentos(user_id, telefone, comprovante_whatsapp_tentado_em)
where comprovante_whatsapp_tentado_em is not null;

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  pedido uuid;
  comprovante jsonb;
begin
  if p_telefone !~ '^(55)?[1-9][0-9]{9,10}$' then
    raise exception 'Telefone inválido.' using errcode='22023';
  end if;
  if length(p_telefone) in (10,11) then p_telefone := '55' || p_telefone; end if;
  pedido := public.solicitar_lavagem(p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio);
  if coalesce(p_whatsapp,false) then
    update public.agendamentos set aceita_comprovante_whatsapp=true where id=pedido;
  end if;
  select jsonb_build_object('id',a.id,'estabelecimento',n.nome,'servico',coalesce(p.nome,s.nome),
    'inicio',a.inicio,'valor',a.valor,'mensal',a.plano_id is not null) into strict comprovante
  from public.agendamentos a
  join public.negocios n on n.user_id=a.user_id
  join public.servicos s on s.user_id=a.user_id and s.id=a.servico_id
  left join public.planos p on p.user_id=a.user_id and p.id=a.plano_id
  where a.id=pedido;
  return comprovante;
end $$;

create function public.reservar_envio_comprovante(p_id uuid,p_slug text) returns jsonb
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  comprovante jsonb;
begin
  select a.* into pedido from public.agendamentos a
  join public.negocios n on n.user_id=a.user_id
  where a.id=p_id and n.slug=p_slug and a.aceita_comprovante_whatsapp
    and a.status='pendente' and a.created_at > now()-interval '15 minutes'
    and a.comprovante_whatsapp_tentado_em is null;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(pedido.user_id::text || ':' || pedido.telefone,0));
  if exists(select 1 from public.agendamentos where user_id=pedido.user_id and telefone=pedido.telefone
    and comprovante_whatsapp_tentado_em > now()-interval '1 minute') then return null; end if;
  update public.agendamentos set comprovante_whatsapp_tentado_em=now()
  where id=pedido.id and comprovante_whatsapp_tentado_em is null and status='pendente' and aceita_comprovante_whatsapp;
  if not found then return null; end if;
  select jsonb_build_object('id',pedido.id,'estabelecimento',n.nome,'servico',coalesce(p.nome,s.nome),
    'inicio',pedido.inicio,'valor',pedido.valor,'mensal',pedido.plano_id is not null,'telefone',pedido.telefone)
    into strict comprovante
  from public.negocios n
  join public.servicos s on s.user_id=n.user_id and s.id=pedido.servico_id
  left join public.planos p on p.user_id=n.user_id and p.id=pedido.plano_id
  where n.user_id=pedido.user_id;
  return comprovante;
end $$;

revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean) to anon,authenticated;
revoke all on function public.reservar_envio_comprovante(uuid,text) from public,anon,authenticated;
grant execute on function public.reservar_envio_comprovante(uuid,text) to service_role;
