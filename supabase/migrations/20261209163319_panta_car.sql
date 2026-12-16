create type public.app_role as enum ('admin','user');
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nome text, email text, avatar_url text, plano text not null default 'trial',
  trial_ends_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  role public.app_role not null, unique(user_id,role)
);
create function public.has_role(_user_id uuid,_role public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select _user_id = auth.uid() and exists(select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke all on function public.has_role(uuid,public.app_role) from public;
grant execute on function public.has_role(uuid,public.app_role) to authenticated,service_role;
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,nome,email) values(new.id,new.raw_user_meta_data->>'full_name',new.email);
  insert into public.user_roles(user_id,role) values(new.id,'user');
  return new;
end $$;
revoke all on function public.handle_new_user() from public;
create trigger handle_new_user after insert on auth.users for each row execute function public.handle_new_user();

create table public.negocios (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  nome text not null check(length(nome) between 2 and 100),
  telefone text not null check(telefone ~ '^[0-9]{10,13}$'),
  slug text not null unique check(slug ~ '^[a-z0-9][a-z0-9-]{2,59}$' and slug not in ('app','login','signup','onboarding','configuracoes','termos','privacidade')),
  logo_url text, cor text not null default '#0369a1' check(cor ~ '^#[a-fA-F0-9]{6}$'),
  updated_at timestamptz not null default now()
);
create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  nome text not null check(length(nome) between 2 and 100),
  preco numeric(10,2) not null check(preco > 0),
  minutos int not null check(minutos between 5 and 480),
  ativo boolean not null default true,
  updated_at timestamptz not null default now(), unique(user_id,id)
);
create table public.bairros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  nome text not null check(length(nome) between 2 and 100),
  ativo boolean not null default true,
  updated_at timestamptz not null default now(), unique(user_id,id), unique(user_id,nome)
);
create table public.planos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  servico_id uuid not null,
  nome text not null check(length(nome) between 2 and 100),
  preco numeric(10,2) not null check(preco > 0),
  lavagens int not null check(lavagens between 1 and 12),
  ativo boolean not null default true,
  updated_at timestamptz not null default now(), unique(user_id,id),
  foreign key(user_id,servico_id) references public.servicos(user_id,id)
);
create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  servico_id uuid not null, bairro_id uuid not null, plano_id uuid,
  cliente text not null check(length(cliente) between 2 and 100),
  telefone text not null check(telefone ~ '^[0-9]{10,13}$'),
  endereco text not null check(length(endereco) between 5 and 240),
  inicio timestamptz not null,
  status text not null default 'pendente' check(status in ('pendente','confirmado','concluido','cancelado')),
  valor numeric(10,2) not null check(valor >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(user_id,servico_id) references public.servicos(user_id,id),
  foreign key(user_id,bairro_id) references public.bairros(user_id,id),
  foreign key(user_id,plano_id) references public.planos(user_id,id)
);
create index agendamentos_data on public.agendamentos(user_id,inicio);
create index agendamentos_status on public.agendamentos(user_id,status);
create index agendamentos_atividade on public.agendamentos(user_id,updated_at desc);

create function public.tg_set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['negocios','servicos','bairros','planos','agendamentos','profiles','user_roles'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon',t);
    execute format('grant select, insert, update, delete on public.%I to authenticated',t);
    execute format('grant all on public.%I to service_role',t);
    if t not in ('profiles','user_roles') then
      execute format('create policy proprietario on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',t);
      execute format('create trigger tg_set_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()',t);
    end if;
  end loop;
end $$;
create policy perfil_proprio on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy papel_proprio on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create function public.catalogo_publico(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome',n.nome,'logo_url',n.logo_url,'cor',n.cor,
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome,'preco',preco,'minutos',minutos) order by nome) from public.servicos where user_id=n.user_id and ativo),'[]'),
    'bairros',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome) order by nome) from public.bairros where user_id=n.user_id and ativo),'[]'),
    'planos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nome',p.nome,'preco',p.preco,'lavagens',p.lavagens,'servico_id',p.servico_id) order by p.nome) from public.planos p join public.servicos s on s.user_id=p.user_id and s.id=p.servico_id where p.user_id=n.user_id and p.ativo and s.ativo),'[]'))
  from public.negocios n where n.slug=p_slug
$$;
create function public.solicitar_lavagem(p_slug text,p_servico uuid,p_bairro uuid,p_plano uuid,p_cliente text,p_telefone text,p_endereco text,p_inicio timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare dono uuid; preco_servico numeric; preco_plano numeric; pedido uuid;
begin
  if p_inicio is null or p_inicio <= now() or p_inicio > now() + interval '90 days' then
    raise exception 'Data fora do período de agendamento.';
  end if;
  select user_id into dono from public.negocios where slug=p_slug;
  select preco into preco_servico from public.servicos where user_id=dono and id=p_servico and ativo;
  if preco_servico is null or not exists(select 1 from public.bairros where user_id=dono and id=p_bairro and ativo) then
    raise exception 'Serviço ou bairro indisponível.';
  end if;
  if p_plano is not null then
    select preco into preco_plano from public.planos where user_id=dono and id=p_plano and servico_id=p_servico and ativo;
    if preco_plano is null then raise exception 'Plano indisponível.'; end if;
  end if;
  insert into public.agendamentos(user_id,servico_id,bairro_id,plano_id,cliente,telefone,endereco,inicio,valor)
  values(dono,p_servico,p_bairro,p_plano,trim(p_cliente),p_telefone,trim(p_endereco),p_inicio,coalesce(preco_plano,preco_servico))
  returning id into pedido;
  return pedido;
end $$;
revoke all on function public.catalogo_publico(text) from public;
revoke all on function public.solicitar_lavagem(text,uuid,uuid,uuid,text,text,text,timestamptz) from public;
grant execute on function public.catalogo_publico(text) to anon,authenticated;
grant execute on function public.solicitar_lavagem(text,uuid,uuid,uuid,text,text,text,timestamptz) to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('logos','logos',true,2097152,array['image/png','image/jpeg','image/webp']);
create policy gerenciar_logo_proprio on storage.objects for all to authenticated
using (bucket_id='logos' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='logos' and (storage.foldername(name))[1]=(select auth.uid())::text);
