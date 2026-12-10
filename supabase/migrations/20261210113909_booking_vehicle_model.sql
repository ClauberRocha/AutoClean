alter table public.agendamentos
  add column modelo_veiculo text check (char_length(modelo_veiculo) between 2 and 80 and modelo_veiculo=upper(trim(modelo_veiculo)));

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text,p_placa text,p_modelo_veiculo text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb; modelo text:=upper(trim(p_modelo_veiculo));
begin
  if modelo is null or char_length(modelo) not between 2 and 80 then
    raise exception 'Informe a marca e o modelo do veículo.' using errcode='22023';
  end if;
  comprovante:=public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,
    p_whatsapp,p_confirmacao_whatsapp,p_transporte,p_endereco_devolucao,p_placa
  );
  update public.agendamentos set modelo_veiculo=modelo where id=(comprovante->>'id')::uuid;
  return comprovante;
end $$;

revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text) to anon,authenticated;

create or replace function public.dados_reagendamento(p_slug text,p_token uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('cliente',a.cliente,'telefone',a.telefone,'bairro',a.bairro_id,'endereco',a.endereco,'placa',a.placa_veiculo,'modeloVeiculo',a.modelo_veiculo)
  from private.links_reagendamento l
  join public.agendamentos a on a.id=l.agendamento_id
  join public.negocios n on n.user_id=a.user_id
  where l.token=p_token and n.slug=p_slug and l.expira_em>now()
    and a.status in ('pendente','cancelado')
$$;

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
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,inicio,status,valor)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.telefone,
        pedido.endereco,pedido.placa_veiculo,pedido.modelo_veiculo,pedido.retirada_devolucao,pedido.endereco_devolucao,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0);
    end loop;
  end if;
  update public.agendamentos set status='confirmado', assinatura_id=assinatura where id=p_id;
end $$;

create or replace function public.renovar_assinatura(p_id uuid) returns void
language plpgsql set search_path='' as $$
declare
  contrato public.assinaturas;
  modelo public.agendamentos;
  proximo timestamptz;
  i int;
begin
  select * into strict contrato from public.assinaturas where id=p_id and user_id=auth.uid() for update;
  if contrato.status <> 'ativa' or contrato.inicio_ciclo > now() then
    raise exception 'Assinatura indisponível para renovação.' using errcode='22023';
  end if;
  proximo := ((contrato.inicio_ciclo at time zone 'America/Fortaleza') + interval '1 month') at time zone 'America/Fortaleza';
  if proximo <= now() then raise exception 'Ciclo vencido. Solicite novo agendamento.' using errcode='22023'; end if;
  select * into strict modelo from public.agendamentos where user_id=contrato.user_id and assinatura_id=p_id order by inicio limit 1;
  for i in 0..contrato.lavagens-1 loop
    insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,inicio,status,valor)
    values(contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,contrato.cliente,contrato.telefone,
      modelo.endereco,modelo.placa_veiculo,modelo.modelo_veiculo,modelo.retirada_devolucao,modelo.endereco_devolucao,proximo+make_interval(days=>i*least(7,28/contrato.lavagens)),'confirmado',case when i=0 then contrato.valor else 0 end);
  end loop;
  update public.assinaturas set inicio_ciclo=proximo where id=p_id;
end $$;
