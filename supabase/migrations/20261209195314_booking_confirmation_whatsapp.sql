alter table public.agendamentos
  add column aceita_confirmacao_whatsapp boolean not null default false,
  add column confirmacao_whatsapp_tentada_em timestamptz,
  add column confirmacao_whatsapp_enviada_em timestamptz;

create function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare comprovante jsonb;
begin
  comprovante := public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,p_whatsapp
  );
  if coalesce(p_confirmacao_whatsapp,false) then
    update public.agendamentos set aceita_confirmacao_whatsapp=true
    where id=(comprovante->>'id')::uuid;
  end if;
  return comprovante;
end $$;

create function public.reservar_envio_confirmacao(p_id uuid,p_dono uuid,p_slug text) returns jsonb
language sql set search_path='' as $$
  update public.agendamentos a set confirmacao_whatsapp_tentada_em=now()
  from public.negocios n
  where a.id=p_id and a.user_id=p_dono and n.user_id=a.user_id and n.slug=p_slug
    and a.aceita_confirmacao_whatsapp and a.status='confirmado' and a.inicio>now()
    and a.confirmacao_whatsapp_tentada_em is null
  returning jsonb_build_object('telefone',a.telefone,'inicio',a.inicio,'estabelecimento',n.nome)
$$;

revoke all on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean) from public;
grant execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean) to anon,authenticated;
revoke all on function public.reservar_envio_confirmacao(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reservar_envio_confirmacao(uuid,uuid,text) to service_role;
