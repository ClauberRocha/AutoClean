alter table public.agendamentos
  add column placa_veiculo text check (placa_veiculo ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$');

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text,p_placa text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb; placa text:=upper(regexp_replace(trim(p_placa),'[-[:space:]]','','g'));
begin
  if placa is null or placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
    raise exception 'Informe uma placa válida.' using errcode='22023';
  end if;
  comprovante:=public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,
    p_whatsapp,p_confirmacao_whatsapp,p_transporte,p_endereco_devolucao
  );
  update public.agendamentos set placa_veiculo=placa where id=(comprovante->>'id')::uuid;
  return comprovante;
end $$;

revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text) to anon,authenticated;

create or replace function public.dados_reagendamento(p_slug text,p_token uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('cliente',a.cliente,'telefone',a.telefone,'bairro',a.bairro_id,'endereco',a.endereco,'placa',a.placa_veiculo)
  from private.links_reagendamento l
  join public.agendamentos a on a.id=l.agendamento_id
  join public.negocios n on n.user_id=a.user_id
  where l.token=p_token and n.slug=p_slug and l.expira_em>now()
    and a.statu…6930 tokens truncated…authenticated;
