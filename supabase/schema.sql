create table if not exists public.wrapped_shares (
  id uuid primary key,
  result jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.wrapped_shares enable row level security;
revoke all on public.wrapped_shares from anon, authenticated;
-- Reads and writes are proxied through Next.js server routes using the service role key.
