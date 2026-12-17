create or replace function public.registrar_entrada_veiculo(p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare agendamento public.agendamentos;
begin
  select * into agendamento from public.agendamentos
  where id=p_id and user_id=auth.uid() for update;
  if not found or agendamento.status <> 'confirmado' or agendamento.entrada_real is not null then
    raise exception 'A entrada já foi registrada ou o pedido não está confirmado.' using errcode='22023';
  end if;
  if clock_timestamp() < agendamento.inicio then
    raise exception 'A entrada só pode ser registrada a partir do horário agendado.' using errcode='22023';
  end if;
  update public.agendamentos set entrada_real=clock_timestamp() where id=p_id;
end
$function$;
