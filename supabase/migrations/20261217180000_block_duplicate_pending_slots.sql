create or replace function public.bloquear_pedido_pendente_duplicado() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='pendente' and exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.id<>new.id and a.status<>'cancelado'
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)')
  ) then
    raise exclusion_violation using message='Este horário já possui uma solicitação pendente.';
  end if;
  return new;
end $$;
drop trigger if exists agenda_bloquear_pendente_duplicado on public.agendamentos;
create trigger agenda_bloquear_pendente_duplicado before insert or update of inicio,fim,status,reserva_inicio,reserva_fim on public.agendamentos for each row execute function public.bloquear_pedido_pendente_duplicado();

