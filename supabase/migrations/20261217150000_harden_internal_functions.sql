-- Restringe funções internas usadas somente por triggers.
revoke execute on function public.vincular_cliente_agendamento() from public, anon, authenticated;
revoke execute on function public.atualizar_historico_cliente() from public, anon, authenticated;

-- A tabela privada não é acessível diretamente; esta policy documenta o isolamento
-- para consultas autenticadas futuras sem abrir acesso a anon.
drop policy if exists links_reagendamento_proprietario on private.links_reagendamento;
create policy links_reagendamento_proprietario on private.links_reagendamento
  for all to authenticated
  using (exists (
    select 1 from public.agendamentos a
    where a.id=links_reagendamento.agendamento_id
      and a.user_id=(select auth.uid())
  ))
  with check (exists (
    select 1 from public.agendamentos a
    where a.id=links_reagendamento.agendamento_id
      and a.user_id=(select auth.uid())
  ));

