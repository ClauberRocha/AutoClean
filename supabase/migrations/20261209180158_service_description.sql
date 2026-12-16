alter table public.servicos
  add column descricao text not null default ''
  check (char_length(descricao) <= 500);

create or replace function public.catalogo_publico(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('nome',n.nome,'logo_url',n.logo_url,'cor',n.cor,
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'nome',nome,'descricao',descricao,'preco',preco,'minutos',minutos) order by nome) from public.servicos where user_id=n.user_id and ativo),'[]'),
    'bairros',coalesce((select jsonb_agg(jsonb_build_object('id'…7000 tokens truncated…13 36% 93%;
    --primary: 199 87% 65%; --primary-foreground: 219 45% 10%;
    --muted: 217 29% 21%; --muted-foreground: 213 23% 73%;
    --accent: 202 55% 22%; --accent-foreground: 198 78% 86%;
    --border: 217 26% 32%; --input: 217 26% 32%; --ring: 199 87% 65%;
    --destructive: 0 80% 70%; --destructive-foreground: 0 0% 10%;
    --secondary: 217 29% 21%; --secondary-foreground: 213 36% 93%;
    --popover: 218 40% 15%; --popover-foreground: 213 36% 93%;
  }
  body { @apply bg-background font-sans text-foreground antialiased; }
  h1,h2,h3 { @apply font-bold tracking-[-0.02em]; }
  :focus-visible { @apply outline outline-2 outline-offset-2 outline-ring; }
}
@layer components {
  .shell { @apply mx-auto w-full max-w-7xl px-4 sm:px-6; }
  .card { @apply min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6; }
  .btn { @apply inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground transition duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-50; }
  .secondary { @apply bg-muted text-foreground; }
  .field { @apply mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 py-2 text-base text-foreground; }
  .label { @apply block text-sm font-semibold; }
  .heading { @apply text-3xl sm:text-4xl; }
}
