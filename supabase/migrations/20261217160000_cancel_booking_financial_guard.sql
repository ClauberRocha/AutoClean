create or replace function public.cancelar_agendamento(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare pedido public.agendamentos; pago numeric;
begin
  if auth.uid() is null then raise exception 'Acesso restrito.' using errcode='42501'; end if;
  select a.* into pedido from public.agendamentos a
  where a.id=p_id and a.user_id=auth.uid() for update;
  if not found then raise exception 'Agendamento indisponível.' using errcode='42501'; end if;
  if pedido.status not in ('pendente','confirmado') then
    raise exception 'Somente pedidos pendentes ou confirmados podem ser cancelados.' using errcode='22023';
  end if;
  select coalesce(c.valor_pago,0) into pago from public.cobrancas c
  where c.user_id=pedido.user_id and c.agendamento_id=pedido.id for update;
  if coalesce(pago,0)>0 then
    raise exception 'Este atendimento possui recebimentos. Trate o recebimento antes de cancelar.' using errcode='23514';
  end if;
  update public.agendamentos set status='cancelado' where id=pedido.id and user_id=auth.uid();
end $$;
revoke all on function public.cancelar_agendamento(uuid) from public,anon;
grant execute on function public.cancelar_agendamento(uuid) to authenticated;

