-- Atomic migration; apply first to a test database. Inconsistent legacy data
-- must be reviewed separately, not changed or deleted implicitly.
begin;
set local search_path = public, extensions;
set local lock_timeout = '10s';

-- Optional relationships must belong to the same establishment, even when
-- written by a SECURITY DEFINER function or by the service role.
alter table public.lavadores add constraint lavadores_conta_id_unique unique (user_id,id);
alter table public.clientes add constraint clientes_conta_id_unique unique (user_id,id);
alter table public.agendamentos
  drop constraint agendamentos_lavador_id_fkey,
  drop constraint agendamentos_cliente_id_fkey,
  add constraint agenda_lavador_mesma_conta
    foreign key (user_id,lavador_id) references public.lavadores(user_id,id)
    on delete set null (lavador_id),
  add constraint agenda_cliente_mesma_conta
    foreign key (user_id,cliente_id) references public.clientes(user_id,id)
    on delete set null (cliente_id);
create index agendamentos_conta_lavador_idx on public.agendamentos(user_id,lavador_id);

create or replace function public.atualizar_historico_cliente()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.cliente_id is not null and new.status='concluido'
     and (tg_op='INSERT' or old.status is distinct from 'concluido') then
    update public.clientes
    set total_lavagens=total_lavagens+1,
        total_gasto=total_gasto+coalesce(new.valor,0),
        ultimo_atendimento=coalesce(new.conclusao_real,new.fim,new.inicio),
        updated_at=now()
    where id=new.cliente_id and user_id=new.user_id;
  end if;
  return new;
end $$;
revoke execute on function public.atualizar_historico_cliente() from public,anon,authenticated;

-- A constraint checks the final interval, after the duration and transport
-- triggers, and arbitrates overlapping writes from concurrent transactions.
-- Cancelled and completed work does not reserve a washer.
alter table public.agendamentos add constraint agenda_lavador_sem_sobreposicao
  exclude using gist (
    user_id with =, lavador_id with =,
    tstzrange(reserva_inicio,reserva_fim,'[)') with &&
  ) where (lavador_id is not null and status not in ('cancelado','concluido'));
drop trigger agenda_bloquear_sobreposicao_lavador on public.agendamentos;
drop function public.bloquear_sobreposicao_lavador();

-- Keep the existing trigger for its friendly error, but enforce the same
-- pending-order invariant at write time, including document-only updates.
create unique index agenda_pendente_telefone_unique
  on public.agendamentos(user_id,telefone) where status='pendente';
create unique index agenda_pendente_documento_unique
  on public.agendamentos(user_id,cliente_documento)
  where status='pendente' and cliente_documento is not null;

-- Public API writes must not bypass the state-transition and financial RPCs.
-- The browser only inserts manual bookings and directly assigns a washer.
-- Preserve SELECT for RLS and the existing service-role access for integrations.
revoke all on public.agendamentos from public,anon,authenticated;
grant select on public.agendamentos to authenticated;
grant insert (user_id,servico_id,bairro_id,cliente,telefone,endereco,
  placa_veiculo,modelo_veiculo,inicio,fim,reserva_inicio,reserva_fim,
  retirada_devolucao,status,valor,aceita_confirmacao_whatsapp,aceita_conclusao_whatsapp)
  on public.agendamentos to authenticated;
grant update (lavador_id) on public.agendamentos to authenticated;
create policy agenda_insert_manual on public.agendamentos
  as restrictive for insert to authenticated
  with check (status='confirmado' and plano_id is null and assinatura_id is null);

-- The existing completion RPC already verifies auth.uid(), tenant and
-- confirmed status under a row lock. It now performs its validated write
-- with definer privileges, as the other booking RPCs do.
alter function public.concluir_lavagem(uuid,timestamptz) security definer;
revoke all on function public.concluir_lavagem(uuid,timestamptz) from public,anon;
grant execute on function public.concluir_lavagem(uuid,timestamptz) to authenticated;
commit;
