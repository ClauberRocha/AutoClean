create function public.bloquear_solicitacao_em_horario_confirmado() returns trigger
language plpgsql set search_path='' as $$
begin
  -- agenda_horario and agenda_vaga run first and calculate the interval under the agenda lock.
  if new.status='pendente' and exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.status in ('confirmado','concluido')
      and tstzrange(a.inicio,a.fim,'[)') && tstzrange(new.inicio,new.fim,'[)')
  ) then
    raise exclusion_violation using message='Já existe um atendimento confirmado neste horário.';
  end if;
  return new;
end $$;

create trigger agenda_validar_confirmado before insert on public.agendamentos
for each row execute function public.bloquear_solicitacao_em_horario_confirmado();

create or replace function public.horarios_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer)
returns table(inicio timestamptz)
language sql stable security definer set search_path='' as $$
  with candidatos as (
    select n.user_id,s.minutos,
      (p_data+d.dia+time '08:00'+make_interval(mins=>h.minutos)) at time zone 'America/Fortaleza' as inicio
    from public.negocios n
    join public.servicos s on s.user_id=n.user_id and s.id=p_servico and s.ativo
    cross join generate_series(0,least(greatest(coalesce(p_dias,1),1),31)-1) d(dia)
    cross join generate_series(0,585,15) h(minutos)
    where n.slug=p_slug and p_data between (now() at time zone 'America/Fortaleza')::date
      and (now() at time zone 'America/Fortaleza')::date+90
      and (s.minutos>600 or h.minutos+s.minutos<=600)
  )
  select c.inicio from candidatos c
  cross join lateral (
    select coalesce(bool_or(a.status in ('confirmado','concluido')),false) as confirmado,
      count(distinct a.vaga_agenda) as vagas_ocupadas
    from public.agendamentos a
    where a.user_id=c.user_id and a.status<>'cancelado'
      and tstzrange(a.inicio,a.fim,'[)') && tstzrange(c.inicio,c.inicio+make_interval(mins=>c.minutos),'[)')
  ) ocupacao
  where c.inicio>now() and c.inicio<=now()+interval '90 days'
    and not ocupacao.confirmado and ocupacao.vagas_ocupadas<2
  order by c.inicio
$$;

create function public.dias_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer)
returns table(dia date)
language sql stable set search_path='' as $$
  select distinct (h.inicio at time zone 'America/Fortaleza')::date
  from public.horarios_disponiveis(p_slug,p_servico,p_data,p_dias) h
$$;

revoke all on function public.dias_disponiveis(text,uuid,date,integer) from public;
grant execute on function public.dias_disponiveis(text,uuid,date,integer) to anon,authenticated;
