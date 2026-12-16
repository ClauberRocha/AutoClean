alter table public.lavadores drop constraint if exists lavadores_telefone_check;
alter table public.lavadores add constraint lavadores_telefone_check check (telefone ~ '^[0-9]{10,13}$' and telefone !~ '^([0-9])\\1+$');
