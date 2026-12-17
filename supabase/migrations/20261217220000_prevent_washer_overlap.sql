create or replace function public.bloquear_sobreposicao_lavador()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.lavador_id is not null and new.status <> 'cancelado' and exists (
    select 1
    from public.agendamentos a
    where a.user_id=new.user_id
      and a.id<>new.id
      and a.lavador_id=new.lavador_id
      and a.status not in ('cancelado','concluido')
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)')
  ) then
    raise exclusion_violation using message='Este lavador já está escalado para outro atendimento neste horário.';
  end if;
  return new;
end
$function$;

drop trigger if exists agenda_bloquear_sobreposicao_lavador on public.agendamentos;
create trigger agenda_bloquear_sobreposicao_lavador
before insert or update of lavador_id, inicio, fim, status, reserva_inicio, reserva_fim
on public.agendamentos
for each row execute function public.bloquear_sobreposicao_lavador();
