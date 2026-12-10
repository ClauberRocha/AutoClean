alter table public.cobrancas drop constraint cobrancas_user_id_agendamento_id_fkey,
  add constraint cobrancas_user_id_agendamento_id_fkey foreign key(user_id,agendamento_id) references public.agendamentos(user_id,id);
alter table public.recebimentos drop constraint recebimentos_user_id_cobranca_id_fkey,
  add constraint recebimentos_user_id_cobranca_id_fkey foreign key(user_id,cobranca_id) references public.cobrancas(user_id,id);

create or replace function public.confirmar_agendamento(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare
  pedido public.agendamentos;
  plano public.planos;
  assinatura uuid;
  i int;
begin
  select * into strict pedido from public.agendamentos where id=p_id and user_id=auth.uid() for update;
  if pedido.status <> 'pendente' or pedido.reserva_inicio <= now() then
    raise exception 'Escolha um pedido pendente com data futura.' using errcode='22023';
  end if;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos where user_id=pedido.user_id and id=pedido.plano_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning id into assinatura;
    for i in 1..plano.lavagens-1 loop
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,cliente_documento,telefone,endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,aceita_conclusao_whatsapp,inicio,status,valor)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.cliente_documento,pedido.telefone,
        pedido.endereco,pedido.placa_veiculo,pedido.modelo_veiculo,pedido.retirada_devolucao,pedido.endereco_devolucao,pedido.aceita_conclusao_whatsapp,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0);
    end loop;
  end if;
  update public.agendamentos set status='confirmado', assinatura_id=assinatura where id=p_id;
end $$;
