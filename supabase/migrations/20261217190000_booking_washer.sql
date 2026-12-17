alter table public.agendamentos
  add column if not exists lavador_id uuid references public.lavadores(id) on delete set null;

create index if not exists agendamentos_lavador_id_idx on public.agendamentos(lavador_id);
