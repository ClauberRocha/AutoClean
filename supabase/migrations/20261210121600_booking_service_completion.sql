alter table public.agendamentos
  add column entrada_real timestamptz,
  add column conclusao_real timestamptz,
  add column aceita_conclusao_whatsapp boolean not null default false,
  add column conclusao_whatsapp_tentada_em timestamptz,
  add column conclusao_whatsapp_enviada_em timestamptz,
  add constraint agenda_tempos_reais check(
    (entrada_real is null or isfinite(entrada_real))
    and (conclusao_real is null or
      (status='concluido' and entrada_real is not null and isfinite(conclusao_real) and conclusao_real>=entrada_real))
  );

create function public.registrar_entrada_veiculo(p_id uuid) returns void
language plpgsql set search_path='' as $$
begin
  update public.agendamentos set entrada_real=clock_timestamp()
  where id=p_id and user_id=auth.uid() and status='confirmado' and entrada_real is null;
  if not found then
    raise exception 'A entrada já foi registrada ou o pedido não está confirmado.' using errcode='22023';
  end if;
end $$;

create function public.concluir_lavagem(p_id uuid,p_entrada timestamptz) returns void
language plpgsql set search_path='' as $$
declare
  entrada timestamptz;
  fim_real timestamptz;
begin
  select coalesce(a.entrada_real,p_entrada) into entrada
  from public.agendamentos a where a.id=p_id and a.user_id=auth.uid() and a.status='confirmado' for update;
  if not found then raise exception 'Confirme o pedido antes de concluir.' using errcode='22023'; end if;
  fim_real:=clock_timestamp();
  if entrada is null or not isfinite(entrada) or entrada>fim_real then
    raise exception 'Informe uma data e hora válidas para a entrada do veículo.' using errcode='22023';
  end if;
  update public.agendamentos set entrada_real=entrada,conclusao_real=fim_real,status='concluido' where id=p_id;
end $$;

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text,p_placa text,p_modelo_veiculo text,p_conclusao_whatsapp boolean
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb;
begin
  comprovante:=public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,
    p_whatsapp,p_confirmacao_whatsapp,p_transporte,p_endereco_devolucao,p_placa,p_modelo_veiculo
  );
  if coalesce(p_conclusao_whatsapp,false) then
    update public.agendamentos set aceita_conclusao_whatsapp=true where id=(comprovante->>'id')::uuid;
  end if;
  return comprovante;
end $$;

create function public.reservar_envio_conclusao(p_id uuid,p_dono uuid,p_slug text) returns jsonb
language sql set search_path='' as $$
  update public.agendamentos a set conclusao_whatsapp_tentada_em=now()
  from public.negocios n
  where a.id=p_id and a.user_id=p_dono and n.user_id=a.user_id and n.slug=p_slug
    and a.aceita_conclusao_whatsapp and a.status='concluido'
    and a.conclusao_real > now()-interval '30 minutes' and a.conclusao_whatsapp_tentada_em is null
  returning jsonb_build_object('telefone',a.telefone,'retirada_devolucao',a.retirada_devolucao)
$$;

revoke all on function public.registrar_entrada_veiculo(uuid),public.concluir_lavagem(uuid,timestamptz) from public,anon;
grant execute on function public.registrar_entrada_veiculo(uuid),public.concluir_lavagem(uuid,timestamptz) to authenticated;
revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text,boolean) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text,boolean) to anon,authenticated;
revoke all on function public.reservar_envio_conclusao(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reservar_envio_conclusao(uuid,uuid,text) to service_role;
