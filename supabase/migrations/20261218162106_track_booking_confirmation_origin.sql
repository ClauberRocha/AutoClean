begin;

alter table public.agendamentos
  add column if not exists confirmacao_origem text,
  add column if not exists confirmado_em timestamptz;

alter table public.agendamentos drop constraint if exists agendamentos_confirmacao_origem_check;
alter table public.agendamentos add constraint agendamentos_confirmacao_origem_check check (
  confirmacao_origem is null or confirmacao_origem in ('automatica','manual','atendimento_manual')
);

create or replace function public.confirmar_agendamento_interno(p_id uuid, p_origem text)
returns void language plpgsql security definer set search_path=''
as $function$
declare pedido public.agendamentos; plano public.planos; assinatura uuid; i integer;
begin
  if p_origem not in ('automatica','manual','atendimento_manual') then
    raise exception 'Origem de confirmação inválida.' using errcode='22023';
  end if;
  select * into strict pedido from public.agendamentos
   where id=p_id and status='pendente' and reserva_inicio>now() for update;
  if pedido.plano_id is not null then
    select * into strict plano from public.planos
     where id=pedido.plano_id and user_id=pedido.user_id and ativo;
    insert into public.assinaturas(user_id,plano_id,cliente,telefone,inicio_ciclo,lavagens,valor)
    values(pedido.user_id,plano.id,pedido.cliente,pedido.telefone,pedido.inicio,plano.lavagens,pedido.valor)
    returning id into assinatura;
    for i in 1..plano.lavagens-1 loop
      insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,cliente_documento,telefone,endereco,placa_veiculo,modelo_veiculo,retirada_devolucao,endereco_devolucao,aceita_conclusao_whatsapp,inicio,status,valor,confirmacao_origem,confirmado_em)
      values(pedido.user_id,pedido.servico_id,pedido.bairro_id,plano.id,assinatura,pedido.cliente,pedido.cliente_documento,pedido.telefone,pedido.endereco,pedido.placa_veiculo,pedido.modelo_veiculo,pedido.retirada_devolucao,pedido.endereco_devolucao,pedido.aceita_conclusao_whatsapp,pedido.inicio+make_interval(days=>i*least(7,28/plano.lavagens)),'confirmado',0,p_origem,clock_timestamp());
    end loop;
  end if;
  update public.agendamentos set status='confirmado',assinatura_id=assinatura,confirmacao_origem=p_origem,confirmado_em=clock_timestamp() where id=p_id;
end
$function$;

revoke execute on function public.confirmar_agendamento_interno(uuid,text) from public,anon,authenticated;

create or replace function public.confirmar_agendamento(p_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid;
begin
  select user_id into strict v_user from public.agendamentos where id=p_id;
  if auth.uid() is null or v_user is distinct from auth.uid() then
    raise exception 'Acesso negado.' using errcode='42501';
  end if;
  perform public.confirmar_agendamento_interno(p_id,'manual');
end
$function$;

revoke execute on function public.confirmar_agendamento(uuid) from public,anon;

create or replace function public.solicitar_lavagem_com_comprovante(
 p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,p_endereco text,
 p_inicio timestamptz,p_whatsapp boolean,p_confirmacao_whatsapp boolean,p_transporte boolean,
 p_endereco_devolucao text,p_placa text,p_modelo_veiculo text,p_conclusao_whatsapp boolean,p_documento text
)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_pedido uuid;
 v_comprovante jsonb;
 v_confirmacao_automatica boolean;
 v_documento text:=regexp_replace(upper(p_documento),'[^A-Z0-9]','','g');
 v_modelo text:=nullif(upper(trim(p_modelo_veiculo)),'');
 v_placa text:=upper(regexp_replace(trim(p_placa),'[-[:space:]]','','g'));
begin
 if v_documento is null or v_documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
  raise exception 'Informe o CPF ou CNPJ no formato correto.' using errcode='22023';
 end if;
 if v_placa is null or v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
  raise exception 'Informe uma placa válida.' using errcode='22023';
 end if;
 if v_modelo is not null and char_length(v_modelo) not between 2 and 80 then
  raise exception 'Informe a marca e o modelo ou deixe o campo em branco.' using errcode='22023';
 end if;
 v_pedido:=public.solicitar_lavagem(p_slug,p_servico,p_bairro,p_plano,p_cliente,p_telefone,p_endereco,p_inicio);
 update public.agendamentos set aceita_comprovante_whatsapp=coalesce(p_whatsapp,false),aceita_confirmacao_whatsapp=coalesce(p_confirmacao_whatsapp,false),retirada_devolucao=coalesce(p_transporte,false),endereco_devolucao=nullif(trim(p_endereco_devolucao),''),placa_veiculo=v_placa,modelo_veiculo=v_modelo,aceita_conclusao_whatsapp=coalesce(p_conclusao_whatsapp,false),cliente_documento=v_documento where id=v_pedido;
 select n.confirmacao_automatica into v_confirmacao_automatica from public.negocios n join public.agendamentos a on a.user_id=n.user_id where a.id=v_pedido;
 if coalesce(v_confirmacao_automatica,false) then perform public.confirmar_agendamento_interno(v_pedido,'automatica'); end if;
 select jsonb_build_object('id',a.id,'estabelecimento',n.nome,'servico',coalesce(p.nome,s.nome),'inicio',a.inicio,'valor',a.valor,'mensal',a.plano_id is not null,'retirada_devolucao',a.retirada_devolucao,'placa_veiculo',a.placa_veiculo,'modelo_veiculo',a.modelo_veiculo,'cliente',a.cliente,'confirmado',a.status='confirmado') into v_comprovante
 from public.agendamentos a join public.negocios n on n.user_id=a.user_id join public.servicos s on s.user_id=a.user_id and s.id=a.servico_id left join public.planos p on p.user_id=a.user_id and p.id=a.plano_id where a.id=v_pedido;
 return v_comprovante;
end
$function$;

create or replace function public.marcar_confirmacao_atendimento_manual()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if new.status='confirmado' and new.confirmacao_origem is null then
  new.confirmacao_origem:='atendimento_manual';
  new.confirmado_em:=coalesce(new.confirmado_em,clock_timestamp());
 end if;
 return new;
end
$function$;

drop trigger if exists agendamento_confirmacao_atendimento_manual on public.agendamentos;
create trigger agendamento_confirmacao_atendimento_manual before insert on public.agendamentos for each row execute function public.marcar_confirmacao_atendimento_manual();

create or replace function public.renovar_assinatura(p_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare contrato public.assinaturas; modelo public.agendamentos; proximo timestamptz; i int;
begin
 select * into strict contrato from public.assinaturas where id=p_id and user_id=auth.uid() for update;
 if contrato.status<>'ativa' then raise exception 'Assinatura indisponível para renovação.' using errcode='22023'; end if;
 proximo:=greatest(((contrato.inicio_ciclo at time zone 'America/Sao_Paulo')+interval '1 month') at time zone 'America/Sao_Paulo',now()+interval '15 minutes');
 select * into strict modelo from public.agendamentos where user_id=contrato.user_id and assinatura_id=p_id order by inicio limit 1;
 for i in 0..contrato.lavagens-1 loop
  insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,assinatura_id,cliente,telefone,endereco,retirada_devolucao,endereco_devolucao,inicio,status,valor,confirmacao_origem,confirmado_em)
  values(contrato.user_id,modelo.servico_id,modelo.bairro_id,contrato.plano_id,contrato.id,contrato.cliente,contrato.telefone,modelo.endereco,modelo.retirada_devolucao,modelo.endereco_devolucao,proximo+make_interval(days=>i*least(7,28/contrato.lavagens)),'confirmado',case when i=0 then contrato.valor else 0 end,'manual',clock_timestamp());
 end loop;
 update public.assinaturas set inicio_ciclo=proximo where id=p_id and user_id=auth.uid();
end
$function$;

drop function if exists public.confirmar_agendamento_interno(uuid);

commit;