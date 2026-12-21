-- Fecha avisos do Security Advisor: funções internas não devem ser chamáveis pela API.
-- Funções de gatilho continuam funcionando: o gatilho não depende do privilégio EXECUTE de quem grava.
revoke execute on function public.bloquear_pedido_pendente_duplicado() from public, anon, authenticated;
revoke execute on function public.bloquear_sobreposicao_lavador() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- has_role não é usada pelo app nem por políticas; impede consultar o papel de outro usuário.
revoke execute on function public.has_role(uuid, public.app_role) from public, anon, authenticated;

-- Performance Advisor: cria índice para cada chave estrangeira sem índice de cobertura.
do $$
declare fk record; cols text; idx text;
begin
  for fk in
    select c.conrelid, c.conname, c.conkey, cl.relname
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] @> c.conkey
          and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] <@ c.conkey
      )
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
    from unnest(fk.conkey) with ordinality as k(attnum, ord)
    join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = k.attnum;
    idx := left('idx_' || fk.conname, 63);
    execute format('create index if not exists %I on public.%I (%s)', idx, fk.relname, cols);
  end loop;
end $$;
