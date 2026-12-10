set local search_path = public, extensions;

alter table public.agendamentos add column vaga_agenda smallint;

create function public.atribuir_vaga_agenda() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='cancelado' then
    new.vaga_agenda := null;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,1));
  select vaga into new.vaga_agenda
  from generate_series(1,2) as vagas(vaga)
  where not exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.id<>new.id
      and a.status<>'cancelado' and a.vaga_agenda=vaga
      and tstzrange(a.inicio,a.fim,'[)') && tstzrange(new.inicio,new.fim,'[)')
  )
  order by (vaga is distinct from new.vaga_agenda),vaga
  limit 1;
  if new.vaga_agenda is null then
    raise exclusion_violation using message='As duas vagas estão ocupadas neste horário.';
  end if;
  return new;
end $$;

create trigger agenda_vaga before insert or update of user_id,inicio,fim,servico_id,status,vaga_agenda
on public.agendamentos for each row execute function public.atribuir_vaga_agenda();

do $$
declare pedido uuid;
begin
  for pedido in select id from public.agendamentos where status<>'cancelado' order by inicio,fim,id loop
    update public.agendamentos set vaga_agenda=null where id=pedido;
  end loop;
end $$;

alter table public.agendamentos
  drop constraint agenda_horario_ocupado,
  add constraint agenda_vaga_valida check (
    (status='cancelado' and vaga_agenda is null)
    or (status<>'cancelado' and vaga_agenda is not null and vaga_agenda between 1 and 2)
  ),
  add constraint agenda_horario_ocupado exclude using gist
  (user_id with =, vaga_agenda with =, tstzrange(inicio,fim,'[)') with &&)
  where (status<>'cancelado');

create function public.horarios_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer)
returns table(inicio timestamptz)
language sql stable security definer set search_path='' as $$
  with candidatos as (
    select n.user_id,s.minutos,
      (p_data+d.dia+time '08:00'+make_interval(mins=>h.minutos)) at time zone 'America/Fortaleza' as inicio
    from public.negocios n
    join public.servicos s on s.user_id=n.user_id and s.id=p_servico and s.ativo
    cross join generate_series(0,least(greatest(coalesce(p_dias,1),1),7)-1) d(dia)
    cross join generate_series(0,585,15) h(minutos)
    where n.slug=p_slug and p_data between (now() at time zone 'America/Fortaleza')::date
      and (now() at time zone 'America/Fortaleza')::date+90
      and (s.minutos>600 or h.minutos+s.minutos<=600)
  )
  select c.inicio from candidatos c
  where c.inicio>now() and c.inicio<=now()+interval '90 days'
    and exists (
      select 1 from generate_series(1,2) v(vaga)
      where not exists (
        select 1 from public.agendamentos a
        where a.user_id=c.user_id and a.status<>'cancelado' and a.vaga_agenda=v.vaga
          and tstzrange(a.inicio,a.fim,'[)') && tstzrange(c.inicio,c.inicio+make_interval(mins=>c.minutos),'[)')
      )
    )
  order by c.inicio
$$;

revoke all on function public.horarios_disponiveis(text,uuid,date,integer) from public;
grant execute on function public.horarios_disponiveis(text,uuid,date,integer) to anon,authenticated;
