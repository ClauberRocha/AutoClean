alter table public.lavadores
  add column if not exists recebe_no_dia boolean not null default true;
