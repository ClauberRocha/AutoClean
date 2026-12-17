create or replace function public.renovar_assinatura(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare contrato public.assinaturas; modelo public.agendamentos; proximo timestamptz; i int;
begin
  select * into strict contrato from public.assinaturas where id=p_id and user_id=auth.uid() for update;
  if contrato.status <> 'ativa' then raise exception 'Assinatura indisponível para renovação.' using errcode='22023'; end if;
  proximo := greatest(((contrato.inicio_ciclo at time zone 'America/Sao_Paulo') + interval '1 month') at time zone 'America/Sao_Paulo', now()+interval '15 minutes');
  select * into strict modelo from public.agendamentos where user_id=contrato.user_id and assinatura_id=p_id order by inicio limit 1;
  for i in 0..contrato.lavagens-1 loop
    insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,retirada_devolucao,endereco_devolucao,inicio,status,valor)
    values(contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,contrato.cliente,contrato.telefone,modelo.endereco,modelo.retirada_devolucao,modelo.endereco_devolucao,proximo+make_interval(days=>i*least(7,28/contrato.lavagens)),'confirmado',case when i=0 then contrato.valor else 0 end);
  end loop;
  update public.assinaturas set inicio_ciclo=proximo where id=p_id and user_id=auth.uid();
end $$;
revoke all on function public.renovar_assinatura(uuid) from public,anon;
grant execute on function public.renovar_assinatura(uuid) to authenticated;

