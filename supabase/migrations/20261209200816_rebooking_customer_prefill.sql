create schema if not exists private;

create table private.links_reagendamento (
  agendamento_id uuid primary key references public.agendamentos(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  expira_em timestamptz not null
);
alter table private.links_reagendamento enable row level security;
revoke all on private.links_reagendamento from public,anon,authenticated;

create function public.criar_link_reagendamento(p_agendamento uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare token_link uuid;
begin
  if auth.uid() is null or not exists(
    select 1 from public.agendamentos a
    where a.id=p_agendamento and a.user_id=auth.uid() and a.status in ('pendente','cancelado')
  ) then return null; end if;

  insert into private.links_reagendamento as atual(agendamento_id,expira_em)
  values(p_agendamento,now()+interval '7 days')
  on conflict(agendamento_id) do update
  set token=case when atual.expira_em>now() then atual.token else excluded.token end,
      expira_em=case when atual.expira_em>now() then atual.expira_em else excluded.expira_em end
  returning token into token_link;
  return token_link;
end $$;

create function public.dados_reagendamento(p_slug text,p_token uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('cliente',a.cliente,'telefone',a.telefone,'bairro',a.bairro_id,'endereco',a.endereco)
  from private.links_reagendamento l
  join public.agendamentos a on a.id=l.agendamento_id
  join public.negocios n on n.user_id=a.user_id
  where l.token=p_token and n.slug=p_slug and l.expira_em>now()
    and a.status in ('pendente','cancelado')
$$;

revoke all on function public.criar_link_reagendamento(uuid) from public,anon;
grant execute on function public.criar_link_reagendamento(uuid) to authenticated;
revoke all on function public.dados_reagendamento(text,uuid) from public;
grant execute on function public.dados_reagendamento(text,uuid) to anon,authenticated;
