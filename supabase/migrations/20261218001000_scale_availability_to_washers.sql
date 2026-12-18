-- A lista pública usa a mesma capacidade dinâmica da Agenda: lavadores ativos.
create or replace function public.horarios_disponiveis(p_slug text,p_servico uuid,p_data date,p_dias integer,p_transporte boolean)
returns table(inicio timestamptz) language sql stable security definer set search_path to ''
as $function$
with candidatos as (
  select n.user_id,s.minutos,(p_data+d.dia+time '08:00'+make_interval(mins=>h.minutos)) at time zone 'America/Fortaleza' as inicio
  from public.negocios n join public.servicos s on s.user_id=n.user_id and s.id=p_servico and s.ativo
  cross join generate_series(0,least(greatest(coalesce(p_dias,1),1),31)-1) d(dia)
  cross join generate_series(0,585,15) h(minutos)
  where n.slug=p_slug and p_data between (now() at time zone 'America/Fortaleza')::date and (now() at time zone 'America/Fortaleza')::date+90
    and (not coalesce(p_transporte,false) or h.minutos>=30)
    and (s.minutos>600 or h.minutos+s.minutos+case when p_transporte then 30 else 0 end<=600)
)
select c.inicio from candidatos c
cross join lateral (select greatest(count(*) filter (where l.ativo),1)::integer capacidade from public.lavadores l where l.user_id=c.user_id) cap
cross join lateral (select count(distinct a.vaga_agenda) vagas_ocupadas from public.agendamentos a where a.user_id=c.user_id and a.status<>'cancelado' and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end,c.inicio+make_interval(mins=>c.minutos)+case when p_transporte then interval '30 minutes' else interval '0 minutes' end,'[)')) ocupacao
where c.inicio-case when p_transporte then interval '30 minutes' else interval '0 minutes' end>now() and c.inicio<=now()+interval '90 days' and ocupacao.vagas_ocupadas<cap.capacidade
order by c.inicio
$function$;
