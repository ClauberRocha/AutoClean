alter table public.negocios
  add column if not exists confirmacao_automatica boolean not null default false;

-- As funções de confirmação e os gatilhos foram aplicados no projeto Supabase
-- na migration automatic_booking_confirmation, preservando as sobrecargas
-- públicas existentes e revogando a função interna security definer.
