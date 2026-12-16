alter table public.lavadores add column if not exists comissao_tipo text not null default 'percentual' check (comissao_tipo in ('percentual','fixa'));
