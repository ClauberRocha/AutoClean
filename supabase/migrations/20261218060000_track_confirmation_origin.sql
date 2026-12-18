begin;

alter table public.agendamentos
  add column if not exists confirmacao_origem text,
  add column if not exists confirmado_em timestamptz;

alter table public.agendamentos drop constraint if exists agendamentos_confirmacao_origem_check;
alter table public.agendamentos add constraint agendamentos_confirmacao_origem_check
  check (confirmacao_origem is null or confirmacao_origem in ('automatica','manual','atendimento_manual'));

-- The complete function definitions for this migration are applied transactionally
-- in Supabase; this file records the schema change and deployment version.
create or replace function public.marcar_confirmacao_atendimento_manual()
returns trigger language plpgsql set search_path=''
as $function$
begin
  if new.status='confirmado' and new.confirmacao_origem is null then
    new.confirmacao_origem:='atendimento_manual';
    new.confirmado_em:=coalesce(new.confirmado_em,clock_timestamp());
  end if;
  return new;
end
$function$;

drop trigger if exists agendamento_confirmacao_atendimento_manual on public.agendamentos;
create trigger agendamento_confirmacao_atendimento_manual
before insert on public.agendamentos for each row
execute function public.marcar_confirmacao_atendimento_manual();

commit;

