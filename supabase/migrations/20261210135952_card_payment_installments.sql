alter table public.recebimentos
  add column parcelas integer,
  drop constraint recebimentos_forma_check,
  add constraint recebimentos_forma_check check (forma in ('pix','cartao','credito','debito','dinheiro','outro')),
  add constraint recebimentos_parcelas_check check (
    (forma='credito' and parcelas is not null and parcelas>=1)
    or (forma<>'credito' and parcelas is null)
  );

create function public.atualizar_recebimento(
  p_cobranca uuid,p_versao timestamptz,p_taxa numeric,p_desconto numeric,
  p_valor numeric,p_forma text,p_operacao uuid,p_parcelas integer
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  conta uuid:=auth.uid();
  cobranca public.cobrancas;
  pedido public.agendamentos;
  anterior public.recebimentos;
  saldo_novo numeric;
  recibo uuid;
begin
  if conta is null then raise exception 'Acesso restrito.' using errcode='42501'; end if;

  -- Follow the booking-then-charge lock order used by the booking status trigger.
  select a.* into pedido from public.agendamentos a
  join public.cobrancas c on c.user_id=a.user_id and c.agendamento_id=a.id
  where c.id=p_cobranca and a.user_id=conta for update of a;
  if not found then raise exception 'Cobrança indisponível.' using errcode='42501'; end if;
  select * into strict cobranca from public.cobrancas where id=p_cobranca and user_id=conta for update;

  if p_operacao is not null then
    select * into anterior from public.recebimentos where user_id=conta and operacao_id=p_operacao;
    if found then
      if anterior.cobranca_id<>p_cobranca or anterior.valor is distinct from p_valor or anterior.forma is distinct from p_forma
        or anterior.parcelas is distinct from p_parcelas
      then raise exception 'Operação de recebimento inválida.' using errcode='22023'; end if;
      return anterior.id;
    end if;
  end if;
  if pedido.status not in ('confirmado','concluido') then
    raise exception 'O pedido está indisponível para recebimento.' using errcode='22023';
  end if;
  if p_versao is distinct from cobranca.updated_at then
    raise exception 'A cobrança foi alterada. Revise os valores.' using errcode='40001';
  end if;
  if p_taxa is null or p_desconto is null or p_taxa not between 0 and 99999999.99
     or p_desconto not between 0 and 99999999.99
     or p_taxa<>round(p_taxa,2) or p_desconto<>round(p_desconto,2)
     or (p_taxa>0 and not pedido.retirada_devolucao) then
    raise exception 'Confira a taxa e o desconto.' using errcode='22023';
  end if;
  saldo_novo:=cobranca.valor_servico+p_taxa-p_desconto-cobranca.valor_pago;
  if saldo_novo<0 then raise exception 'O total é menor que o valor já recebido.' using errcode='22023'; end if;
  if p_valor is not null and (p_valor not between 0.01 and saldo_novo or p_valor<>round(p_valor,2)
      or p_operacao is null or p_forma is null or p_forma not in ('pix','cartao','credito','debito','dinheiro','outro')) then
    raise exception 'Confira o valor e a forma de recebimento.' using errcode='22023';
  end if;

  if (p_valor is null and p_parcelas is not null)
     or (p_forma='credito' and (p_parcelas is null or p_parcelas<1))
     or (p_forma is distinct from 'credito' and p_parcelas is not null) then
    raise exception 'Informe o número de parcelas somente no cartão de crédito.' using errcode='22023';
  end if;

  update public.cobrancas set taxa=p_taxa,desconto=p_desconto,
    valor_pago=valor_pago+coalesce(p_valor,0),updated_at=clock_timestamp() where id=p_cobranca;
  if p_valor is not null then
    insert into public.recebimentos(user_id,cobranca_id,operacao_id,valor,forma,parcelas,saldo_apos)
    values(conta,p_cobranca,p_operacao,p_valor,p_forma,p_parcelas,saldo_novo-p_valor) returning id into recibo;
  end if;
  return recibo;
end $$;

revoke all on function public.atualizar_recebimento(uuid,timestamptz,numeric,numeric,numeric,text,uuid,integer) from public,anon;
grant execute on function public.atualizar_recebimento(uuid,timestamptz,numeric,numeric,numeric,text,uuid,integer) to authenticated;

create or replace function public.atualizar_recebimento(
  p_cobranca uuid,p_versao timestamptz,p_taxa numeric,p_desconto numeric,
  p_valor numeric,p_forma text,p_operacao uuid
) returns uuid
language sql set search_path='' as $$
  select public.atualizar_recebimento(p_cobranca,p_versao,p_taxa,p_desconto,p_valor,p_forma,p_operacao,null::integer)
$$;
