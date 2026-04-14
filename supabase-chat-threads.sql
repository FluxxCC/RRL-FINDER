create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  query text,
  year_from text,
  year_to text,
  conversation jsonb not null default '[]'::jsonb,
  papers jsonb not null default '[]'::jsonb,
  selected_ids text[] not null default '{}'::text[],
  rrl text,
  reference_list text[] not null default '{}'::text[],
  assistant_message text,
  suggested_themes text[] not null default '{}'::text[],
  research_gaps text[] not null default '{}'::text[],
  next_step text,
  used_ai boolean not null default false,
  research_state jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.chat_threads add column if not exists title text;
alter table public.chat_threads add column if not exists query text;
alter table public.chat_threads add column if not exists year_from text;
alter table public.chat_threads add column if not exists year_to text;
alter table public.chat_threads add column if not exists conversation jsonb not null default '[]'::jsonb;
alter table public.chat_threads add column if not exists papers jsonb not null default '[]'::jsonb;
alter table public.chat_threads add column if not exists selected_ids text[] not null default '{}'::text[];
alter table public.chat_threads add column if not exists rrl text;
alter table public.chat_threads add column if not exists reference_list text[] not null default '{}'::text[];
alter table public.chat_threads add column if not exists assistant_message text;
alter table public.chat_threads add column if not exists suggested_themes text[] not null default '{}'::text[];
alter table public.chat_threads add column if not exists research_gaps text[] not null default '{}'::text[];
alter table public.chat_threads add column if not exists next_step text;
alter table public.chat_threads add column if not exists used_ai boolean not null default false;
alter table public.chat_threads add column if not exists research_state jsonb;
alter table public.chat_threads add column if not exists created_at timestamptz not null default now();
alter table public.chat_threads add column if not exists updated_at timestamptz not null default now();

alter table public.chat_threads drop constraint if exists chat_threads_user_id_fkey;
alter table public.chat_threads
  add constraint chat_threads_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

create index if not exists chat_threads_user_updated_idx
  on public.chat_threads (user_id, updated_at desc);

create index if not exists chat_threads_user_created_idx
  on public.chat_threads (user_id, created_at desc);

create or replace function public.set_chat_threads_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_chat_threads_updated_at on public.chat_threads;
create trigger set_chat_threads_updated_at
  before update on public.chat_threads
  for each row execute function public.set_chat_threads_updated_at();

alter table public.chat_threads enable row level security;

drop policy if exists chat_threads_select_own on public.chat_threads;
create policy chat_threads_select_own
  on public.chat_threads
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists chat_threads_insert_own on public.chat_threads;
create policy chat_threads_insert_own
  on public.chat_threads
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists chat_threads_update_own on public.chat_threads;
create policy chat_threads_update_own
  on public.chat_threads
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists chat_threads_delete_own on public.chat_threads;
create policy chat_threads_delete_own
  on public.chat_threads
  for delete
  to authenticated
  using (auth.uid() = user_id);
