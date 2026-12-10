-- The limits apply to new receipts without rewriting older payments.
alter table public.recebimentos
  add constraint recebimentos_limite_credito_check check (
    forma<>'credito' or (
      parcelas<=case when valor>600 then 6 else 3 end
      and parcelas<=valor*100
    )
  ) not valid;
