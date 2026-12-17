create or replace function public.bloquear_pedido_pendente_duplicado()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.status='pendente' and exists (
    select 1 from public.agendamentos a
    where a.user_id=new.user_id and a.id<>new.id and a.status='pendente'
      and tstzrange(a.reserva_inicio,a.reserva_fim,'[)') && tstzrange(new.reserva_inicio,new.reserva_fim,'[)')
  ) then
    raise exclusion_violation using message='Este horário já possui uma solicitação pendente.';
  end if;
  return new;
end
$function$;
