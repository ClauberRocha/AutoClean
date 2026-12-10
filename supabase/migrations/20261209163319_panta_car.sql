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
  select _user_id = auth.uid() …2435 tokens truncated…ame="card grid justify-items-center gap-2 text-center"><CalendarDays className="text-primary" aria-hidden/><h2>{title}</h2><p className="text-sm text-muted-foreground">{text}</p>{children}</div>
}

export function Skeleton() {
  return <div className="shell grid gap-3 py-8" aria-busy="true" aria-label="Carregando"><div className="h-12 w-48 animate-pulse rounded-xl bg-muted"/><div className="h-36 animate-pulse rounded-2xl bg-muted"/></div>
}

export class Boundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state = {failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  render() {
    return this.state.failed ? <main className="shell py-12"><Empty title="A página não abriu" text="Atualize a página para tentar novamente."><button className="btn" onClick={() => location.reload()}>Atualizar</button></Empty></main> : this.props.children
  }
}
