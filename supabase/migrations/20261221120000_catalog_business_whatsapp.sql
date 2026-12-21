-- Expõe o WhatsApp comercial no catálogo público para o botão "Fale conosco".
-- O telefone do estabelecimento já é divulgado por ele no link de agendamento.
create or replace function public.catalogo_publico(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome',n.nome,'logo_url',n.logo_url,'cor',n.cor,'telefone',n.telefone,
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome,'descricao',descricao,'preco',preco,'minutos',minutos) order by nome) from public.servicos where user_id=n.user_id and ativo),'[]'),
    'bairros',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome) order by nome) from public.bairros where user_id=n.user_id and ativo),'[]'),
    'planos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nome',p.nome,'preco',p.preco,'lavagens',p.lavagens,'servico_id',p.servico_id) order by p.nome) from public.planos p join public.servicos s on s.user_id=p.user_id and s.id=p.servico_id where p.user_id=n.user_id and p.ativo and s.ativo),'[]'))
  from public.negocios n where n.slug=p_slug
$$;
