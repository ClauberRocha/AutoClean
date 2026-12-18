alter table public.agendamentos
  drop constraint if exists agenda_vaga_valida;

alter table public.agendamentos
  add constraint agenda_vaga_valida
  check (
    (status = 'cancelado' and vaga_agenda is null)
    or (status <> 'cancelado' and vaga_agenda is not null and vaga_agenda >= 1)
  );
