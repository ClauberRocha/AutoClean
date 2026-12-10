create or replace function public.solicitar_lavagem_com_comprovante(
  p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,
  p_endereco text,p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,
  p_transporte boolean,p_endereco_devolucao text,p_placa text,p_modelo_veiculo text,p_conclusao_whatsapp boolean,p_documento text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  comprovante jsonb;
  documento text:=regexp_replace(upper(p_documento),'[^A-Z0-9]','','g');
  modelo text:=nullif(upper(trim(p_modelo_veiculo)),'');
  placa text;
begin
  if documento is null or documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
    raise exception 'Informe o CPF ou CNPJ no formato correto.' using errcode='22023';
  end if;
  if modelo is not null and char_length(modelo) not between 2 and 80 then
    raise exception 'Informe a marca e o modelo ou deixe o campo em branco.' using errcode='22023';
  end if;
  comprovante:=public.solicitar_lavagem_com_comprovante(
    p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio,
    p_whatsapp,p_confirmacao_whatsapp,p_transporte,p_endereco_devolucao,p_placa
  );
  update public.agendamentos set
    cliente_documento=documento,modelo_veiculo=modelo,aceita_conclusao_whatsapp=coalesce(p_conclusao_whatsapp,false)
  where id=(comprovante->>'id')::uuid returning placa_veiculo into placa;
  return comprovante || jsonb_build_object('placa_veiculo',placa,'modelo_veiculo',modelo);
end $$;
