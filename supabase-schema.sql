create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  email text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists name text;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles
  add constraint profiles_id_fkey
  foreign key (id) references auth.users(id) on delete cascade;

create unique index if not exists profiles_email_key
  on public.profiles (email)
  where email is not null;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  auth_provider text not null default 'email',
  subscription_plan text not null default 'free' check (subscription_plan in ('free', 'plus', 'premium')),
  subscription_status text not null default 'inactive' check (
    subscription_status in ('inactive', 'trialing', 'active', 'past_due', 'canceled', 'expired', 'paused')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users add column if not exists email text;
alter table public.users add column if not exists full_name text;
alter table public.users add column if not exists avatar_url text;
alter table public.users add column if not exists role text not null default 'user';
alter table public.users add column if not exists auth_provider text not null default 'email';
alter table public.users add column if not exists subscription_plan text not null default 'free';
alter table public.users add column if not exists subscription_status text not null default 'inactive';
alter table public.users add column if not exists created_at timestamptz not null default now();
alter table public.users add column if not exists updated_at timestamptz not null default now();
alter table public.users drop constraint if exists users_id_fkey;
alter table public.users
  add constraint users_id_fkey
  foreign key (id) references auth.users(id) on delete cascade;
alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check
  check (role in ('user', 'admin'));
alter table public.users drop constraint if exists users_subscription_plan_check;
alter table public.users
  add constraint users_subscription_plan_check
  check (subscription_plan in ('free', 'plus', 'premium'));
alter table public.users drop constraint if exists users_subscription_status_check;
alter table public.users
  add constraint users_subscription_status_check
  check (subscription_status in ('inactive', 'trialing', 'active', 'past_due', 'canceled', 'expired', 'paused'));

create unique index if not exists users_email_key
  on public.users (email)
  where email is not null;

create table if not exists public.subscription_plans (
  code text primary key,
  name text not null,
  description text,
  price_php numeric(10, 2) not null default 0,
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year', 'lifetime')),
  search_limit integer,
  rrl_limit integer,
  saved_draft_limit integer,
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscription_plans add column if not exists name text;
alter table public.subscription_plans add column if not exists description text;
alter table public.subscription_plans add column if not exists price_php numeric(10, 2) not null default 0;
alter table public.subscription_plans add column if not exists billing_interval text not null default 'month';
alter table public.subscription_plans add column if not exists search_limit integer;
alter table public.subscription_plans add column if not exists rrl_limit integer;
alter table public.subscription_plans add column if not exists saved_draft_limit integer;
alter table public.subscription_plans add column if not exists features jsonb not null default '[]'::jsonb;
alter table public.subscription_plans add column if not exists is_active boolean not null default true;
alter table public.subscription_plans add column if not exists created_at timestamptz not null default now();
alter table public.subscription_plans add column if not exists updated_at timestamptz not null default now();
alter table public.subscription_plans drop constraint if exists subscription_plans_billing_interval_check;
alter table public.subscription_plans
  add constraint subscription_plans_billing_interval_check
  check (billing_interval in ('month', 'year', 'lifetime'));

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  plan_code text not null references public.subscription_plans(code) on update cascade,
  plan_name text not null,
  status text not null default 'active' check (
    status in ('trialing', 'active', 'past_due', 'canceled', 'expired', 'paused')
  ),
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year', 'lifetime')),
  amount_php numeric(10, 2) not null default 0,
  currency text not null default 'PHP',
  started_at timestamptz not null default now(),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions add column if not exists plan_name text;
alter table public.subscriptions add column if not exists status text not null default 'active';
alter table public.subscriptions add column if not exists billing_interval text not null default 'month';
alter table public.subscriptions add column if not exists amount_php numeric(10, 2) not null default 0;
alter table public.subscriptions add column if not exists currency text not null default 'PHP';
alter table public.subscriptions add column if not exists started_at timestamptz not null default now();
alter table public.subscriptions add column if not exists current_period_start timestamptz not null default now();
alter table public.subscriptions add column if not exists current_period_end timestamptz;
alter table public.subscriptions add column if not exists cancel_at_period_end boolean not null default false;
alter table public.subscriptions add column if not exists canceled_at timestamptz;
alter table public.subscriptions add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.subscriptions add column if not exists created_at timestamptz not null default now();
alter table public.subscriptions add column if not exists updated_at timestamptz not null default now();
alter table public.subscriptions drop constraint if exists subscriptions_user_id_fkey;
alter table public.subscriptions
  add constraint subscriptions_user_id_fkey
  foreign key (user_id) references public.users(id) on delete cascade;
alter table public.subscriptions drop constraint if exists subscriptions_plan_code_fkey;
alter table public.subscriptions
  add constraint subscriptions_plan_code_fkey
  foreign key (plan_code) references public.subscription_plans(code) on update cascade;
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions
  add constraint subscriptions_status_check
  check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired', 'paused'));
alter table public.subscriptions drop constraint if exists subscriptions_billing_interval_check;
alter table public.subscriptions
  add constraint subscriptions_billing_interval_check
  check (billing_interval in ('month', 'year', 'lifetime'));

create index if not exists subscriptions_user_updated_idx
  on public.subscriptions (user_id, updated_at desc);

create index if not exists subscriptions_status_period_idx
  on public.subscriptions (status, current_period_end desc);

create table if not exists public.papers (
  id uuid primary key default gen_random_uuid(),
  external_id text not null,
  source text not null check (source in ('semantic_scholar', 'openalex')),
  title text not null,
  authors text[] not null default '{}'::text[],
  year integer,
  abstract text,
  doi text,
  url text,
  open_access boolean not null default false,
  citation_count integer not null default 0,
  journal text,
  created_at timestamptz not null default now()
);

alter table public.papers add column if not exists authors text[] not null default '{}'::text[];
alter table public.papers add column if not exists open_access boolean not null default false;
alter table public.papers add column if not exists citation_count integer not null default 0;
alter table public.papers add column if not exists created_at timestamptz not null default now();

create unique index if not exists papers_external_id_source_key
  on public.papers (external_id, source);

create unique index if not exists papers_doi_key
  on public.papers (doi)
  where doi is not null;

create index if not exists papers_year_idx
  on public.papers (year desc);

create table if not exists public.saved_rrls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null,
  rrl_text text not null,
  reference_list text[] not null default '{}'::text[],
  used_ai boolean not null default false,
  paper_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.saved_rrls add column if not exists reference_list text[] not null default '{}'::text[];
alter table public.saved_rrls add column if not exists used_ai boolean not null default false;
alter table public.saved_rrls add column if not exists paper_count integer not null default 0;
alter table public.saved_rrls add column if not exists created_at timestamptz not null default now();
alter table public.saved_rrls add column if not exists updated_at timestamptz not null default now();
alter table public.saved_rrls drop constraint if exists saved_rrls_user_id_fkey;
alter table public.saved_rrls
  add constraint saved_rrls_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

create index if not exists saved_rrls_user_created_idx
  on public.saved_rrls (user_id, created_at desc);

create table if not exists public.saved_rrl_papers (
  id uuid primary key default gen_random_uuid(),
  rrl_id uuid not null references public.saved_rrls(id) on delete cascade,
  paper_id uuid not null references public.papers(id) on delete cascade
);

alter table public.saved_rrl_papers drop constraint if exists saved_rrl_papers_rrl_id_fkey;
alter table public.saved_rrl_papers
  add constraint saved_rrl_papers_rrl_id_fkey
  foreign key (rrl_id) references public.saved_rrls(id) on delete cascade;

alter table public.saved_rrl_papers drop constraint if exists saved_rrl_papers_paper_id_fkey;
alter table public.saved_rrl_papers
  add constraint saved_rrl_papers_paper_id_fkey
  foreign key (paper_id) references public.papers(id) on delete cascade;

create unique index if not exists saved_rrl_papers_rrl_paper_key
  on public.saved_rrl_papers (rrl_id, paper_id);

create index if not exists saved_rrl_papers_rrl_idx
  on public.saved_rrl_papers (rrl_id);

create index if not exists saved_rrl_papers_paper_idx
  on public.saved_rrl_papers (paper_id);

create table if not exists public.search_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  query text not null,
  result_count integer not null default 0,
  searched_at timestamptz not null default now()
);

alter table public.search_history add column if not exists result_count integer not null default 0;
alter table public.search_history add column if not exists searched_at timestamptz not null default now();
alter table public.search_history drop constraint if exists search_history_user_id_fkey;
alter table public.search_history
  add constraint search_history_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

create index if not exists search_history_user_searched_idx
  on public.search_history (user_id, searched_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.sync_user_subscription_snapshot(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  latest_subscription public.subscriptions%rowtype;
begin
  select *
  into latest_subscription
  from public.subscriptions
  where user_id = target_user_id
  order by current_period_end desc nulls last, updated_at desc
  limit 1;

  update public.users
  set
    subscription_plan = coalesce(latest_subscription.plan_code, 'free'),
    subscription_status = coalesce(latest_subscription.status, 'inactive'),
    updated_at = now()
  where id = target_user_id;
end;
$$;

create or replace function public.handle_subscription_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sync_user_subscription_snapshot(coalesce(new.user_id, old.user_id));
  return coalesce(new, old);
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
  set
    name = excluded.name,
    email = excluded.email,
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    updated_at = now();

  insert into public.users (id, email, full_name, avatar_url, auth_provider)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(new.app_meta_data ->> 'provider', 'email')
  )
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = excluded.full_name,
    avatar_url = coalesce(excluded.avatar_url, public.users.avatar_url),
    auth_provider = excluded.auth_provider,
    updated_at = now();

  return new;
end;
$$;

create or replace function public.handle_updated_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set
    name = coalesce(new.raw_user_meta_data ->> 'name', public.profiles.name),
    email = new.email,
    avatar_url = coalesce(new.raw_user_meta_data ->> 'avatar_url', public.profiles.avatar_url),
    updated_at = now()
  where id = new.id;

  update public.users
  set
    email = new.email,
    full_name = coalesce(new.raw_user_meta_data ->> 'name', public.users.full_name),
    avatar_url = coalesce(new.raw_user_meta_data ->> 'avatar_url', public.users.avatar_url),
    auth_provider = coalesce(new.app_meta_data ->> 'provider', public.users.auth_provider),
    updated_at = now()
  where id = new.id;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute procedure public.handle_updated_user();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_users_updated_at on public.users;
create trigger set_users_updated_at
  before update on public.users
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_subscription_plans_updated_at on public.subscription_plans;
create trigger set_subscription_plans_updated_at
  before update on public.subscription_plans
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute procedure public.set_updated_at();

drop trigger if exists on_subscription_changed on public.subscriptions;
create trigger on_subscription_changed
  after insert or update or delete on public.subscriptions
  for each row execute procedure public.handle_subscription_change();

drop trigger if exists set_saved_rrls_updated_at on public.saved_rrls;
create trigger set_saved_rrls_updated_at
  before update on public.saved_rrls
  for each row execute procedure public.set_updated_at();

insert into public.profiles (id, name, email, avatar_url)
select
  u.id,
  coalesce(u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
  u.email,
  u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do update
set
  name = excluded.name,
  email = excluded.email,
  avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
  updated_at = now();

insert into public.users (id, email, full_name, avatar_url, auth_provider)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
  u.raw_user_meta_data ->> 'avatar_url',
  coalesce(u.app_meta_data ->> 'provider', 'email')
from auth.users u
on conflict (id) do update
set
  email = excluded.email,
  full_name = excluded.full_name,
  avatar_url = coalesce(excluded.avatar_url, public.users.avatar_url),
  auth_provider = excluded.auth_provider,
  updated_at = now();

insert into public.subscription_plans (
  code,
  name,
  description,
  price_php,
  billing_interval,
  search_limit,
  rrl_limit,
  saved_draft_limit,
  features,
  is_active
)
values
  (
    'free',
    'Free',
    'Starter access for trying the RRL Finder workflow.',
    0,
    'month',
    25,
    5,
    5,
    '["Limited AI searches","Basic RRL generation","Basic saved drafts"]'::jsonb,
    true
  ),
  (
    'plus',
    'Plus',
    'Student-friendly paid plan for regular research work.',
    99,
    'month',
    250,
    40,
    50,
    '["More AI searches","More saved drafts","Priority support"]'::jsonb,
    true
  ),
  (
    'premium',
    'Premium',
    'Higher-volume plan for thesis teams and heavy users.',
    499,
    'month',
    null,
    null,
    null,
    '["Very high limits","Unlimited saved drafts","Priority features"]'::jsonb,
    true
  )
on conflict (code) do update
set
  name = excluded.name,
  description = excluded.description,
  price_php = excluded.price_php,
  billing_interval = excluded.billing_interval,
  search_limit = excluded.search_limit,
  rrl_limit = excluded.rrl_limit,
  saved_draft_limit = excluded.saved_draft_limit,
  features = excluded.features,
  is_active = excluded.is_active,
  updated_at = now();

alter table public.profiles enable row level security;
alter table public.users enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.papers enable row level security;
alter table public.saved_rrls enable row level security;
alter table public.saved_rrl_papers enable row level security;
alter table public.search_history enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists users_select_self_or_admin on public.users;
create policy users_select_self_or_admin
  on public.users
  for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists subscription_plans_read_authenticated on public.subscription_plans;
create policy subscription_plans_read_authenticated
  on public.subscription_plans
  for select
  to authenticated
  using (true);

drop policy if exists subscriptions_select_self_or_admin on public.subscriptions;
create policy subscriptions_select_self_or_admin
  on public.subscriptions
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists papers_read_authenticated on public.papers;
create policy papers_read_authenticated
  on public.papers
  for select
  to authenticated
  using (true);

drop policy if exists saved_rrls_select_own on public.saved_rrls;
create policy saved_rrls_select_own
  on public.saved_rrls
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists saved_rrls_admin_read on public.saved_rrls;
create policy saved_rrls_admin_read
  on public.saved_rrls
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists saved_rrls_insert_own on public.saved_rrls;
create policy saved_rrls_insert_own
  on public.saved_rrls
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists saved_rrls_update_own on public.saved_rrls;
create policy saved_rrls_update_own
  on public.saved_rrls
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists saved_rrls_delete_own on public.saved_rrls;
create policy saved_rrls_delete_own
  on public.saved_rrls
  for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists saved_rrl_papers_select_own on public.saved_rrl_papers;
create policy saved_rrl_papers_select_own
  on public.saved_rrl_papers
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.saved_rrls r
      where r.id = saved_rrl_papers.rrl_id
        and r.user_id = auth.uid()
    )
  );

drop policy if exists search_history_select_own on public.search_history;
create policy search_history_select_own
  on public.search_history
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists search_history_admin_read on public.search_history;
create policy search_history_admin_read
  on public.search_history
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists search_history_insert_own on public.search_history;
create policy search_history_insert_own
  on public.search_history
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists search_history_delete_own on public.search_history;
create policy search_history_delete_own
  on public.search_history
  for delete
  to authenticated
  using (auth.uid() = user_id);

create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  name text,
  category text not null check (category in ('general', 'feature', 'bug', 'recommendation')),
  message text not null,
  recommendation text,
  page_path text,
  attachment_bucket text,
  attachment_path text,
  attachment_name text,
  attachment_type text,
  attachment_size integer,
  status text not null default 'new' check (status in ('new', 'reviewed', 'planned', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_feedback_message_length check (char_length(message) between 10 and 3000),
  constraint user_feedback_recommendation_length check (
    recommendation is null or char_length(recommendation) <= 1500
  ),
  constraint user_feedback_attachment_bucket_check check (
    attachment_bucket is null or attachment_bucket = 'feedback-attachments'
  ),
  constraint user_feedback_attachment_type_check check (
    attachment_type is null or attachment_type in ('image/png', 'image/jpeg', 'image/webp')
  ),
  constraint user_feedback_attachment_size_check check (
    attachment_size is null or (attachment_size > 0 and attachment_size <= 5242880)
  ),
  constraint user_feedback_attachment_consistency check (
    (
      attachment_bucket is null and
      attachment_path is null and
      attachment_name is null and
      attachment_type is null and
      attachment_size is null
    ) or (
      attachment_bucket = 'feedback-attachments' and
      attachment_path is not null and
      attachment_name is not null and
      attachment_type is not null and
      attachment_size is not null
    )
  )
);

alter table public.user_feedback add column if not exists email text;
alter table public.user_feedback add column if not exists name text;
alter table public.user_feedback add column if not exists category text;
alter table public.user_feedback add column if not exists message text;
alter table public.user_feedback add column if not exists recommendation text;
alter table public.user_feedback add column if not exists page_path text;
alter table public.user_feedback add column if not exists attachment_bucket text;
alter table public.user_feedback add column if not exists attachment_path text;
alter table public.user_feedback add column if not exists attachment_name text;
alter table public.user_feedback add column if not exists attachment_type text;
alter table public.user_feedback add column if not exists attachment_size integer;
alter table public.user_feedback add column if not exists status text not null default 'new';
alter table public.user_feedback add column if not exists created_at timestamptz not null default now();
alter table public.user_feedback add column if not exists updated_at timestamptz not null default now();
alter table public.user_feedback drop constraint if exists user_feedback_user_id_fkey;
alter table public.user_feedback
  add constraint user_feedback_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.user_feedback drop constraint if exists user_feedback_category_check;
alter table public.user_feedback
  add constraint user_feedback_category_check
  check (category in ('general', 'feature', 'bug', 'recommendation'));
alter table public.user_feedback drop constraint if exists user_feedback_status_check;
alter table public.user_feedback
  add constraint user_feedback_status_check
  check (status in ('new', 'reviewed', 'planned', 'closed'));
alter table public.user_feedback drop constraint if exists user_feedback_message_length;
alter table public.user_feedback
  add constraint user_feedback_message_length
  check (char_length(message) between 10 and 3000);
alter table public.user_feedback drop constraint if exists user_feedback_recommendation_length;
alter table public.user_feedback
  add constraint user_feedback_recommendation_length
  check (recommendation is null or char_length(recommendation) <= 1500);
alter table public.user_feedback drop constraint if exists user_feedback_attachment_bucket_check;
alter table public.user_feedback
  add constraint user_feedback_attachment_bucket_check
  check (attachment_bucket is null or attachment_bucket = 'feedback-attachments');
alter table public.user_feedback drop constraint if exists user_feedback_attachment_type_check;
alter table public.user_feedback
  add constraint user_feedback_attachment_type_check
  check (attachment_type is null or attachment_type in ('image/png', 'image/jpeg', 'image/webp'));
alter table public.user_feedback drop constraint if exists user_feedback_attachment_size_check;
alter table public.user_feedback
  add constraint user_feedback_attachment_size_check
  check (attachment_size is null or (attachment_size > 0 and attachment_size <= 5242880));
alter table public.user_feedback drop constraint if exists user_feedback_attachment_consistency;
alter table public.user_feedback
  add constraint user_feedback_attachment_consistency
  check (
    (
      attachment_bucket is null and
      attachment_path is null and
      attachment_name is null and
      attachment_type is null and
      attachment_size is null
    ) or (
      attachment_bucket = 'feedback-attachments' and
      attachment_path is not null and
      attachment_name is not null and
      attachment_type is not null and
      attachment_size is not null
    )
  );

create index if not exists user_feedback_user_created_idx
  on public.user_feedback (user_id, created_at desc);

create index if not exists user_feedback_status_created_idx
  on public.user_feedback (status, created_at desc);

create index if not exists user_feedback_attachment_path_idx
  on public.user_feedback (attachment_path)
  where attachment_path is not null;

drop trigger if exists set_user_feedback_updated_at on public.user_feedback;
create trigger set_user_feedback_updated_at
  before update on public.user_feedback
  for each row execute procedure public.set_updated_at();

alter table public.user_feedback enable row level security;

drop policy if exists user_feedback_select_own on public.user_feedback;
create policy user_feedback_select_own
  on public.user_feedback
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists user_feedback_admin_read on public.user_feedback;
create policy user_feedback_admin_read
  on public.user_feedback
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists user_feedback_insert_own on public.user_feedback;
create policy user_feedback_insert_own
  on public.user_feedback
  for insert
  to authenticated
  with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-attachments',
  'feedback-attachments',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists feedback_attachments_select_own on storage.objects;
create policy feedback_attachments_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'feedback-attachments'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists feedback_attachments_insert_own on storage.objects;
create policy feedback_attachments_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'feedback-attachments'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists feedback_attachments_delete_own on storage.objects;
create policy feedback_attachments_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'feedback-attachments'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

select id, email, created_at
from auth.users
order by created_at desc;
