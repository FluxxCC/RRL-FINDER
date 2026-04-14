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

alter table public.users enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;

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

drop policy if exists saved_rrls_admin_read on public.saved_rrls;
create policy saved_rrls_admin_read
  on public.saved_rrls
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists search_history_admin_read on public.search_history;
create policy search_history_admin_read
  on public.search_history
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists user_feedback_admin_read on public.user_feedback;
create policy user_feedback_admin_read
  on public.user_feedback
  for select
  to authenticated
  using (public.is_admin());

-- Replace this email with your real account email so you can open /dashboard.
update public.users
set role = 'admin'
where email = 'your-email@example.com';

-- Optional sample subscription insert.
-- Replace the email if you want to test the dashboard with a paid user.
insert into public.subscriptions (
  user_id,
  plan_code,
  plan_name,
  status,
  billing_interval,
  amount_php,
  current_period_start,
  current_period_end
)
select
  u.id,
  'plus',
  'Plus',
  'active',
  'month',
  99,
  now(),
  now() + interval '1 month'
from public.users u
where u.email = 'student@example.com'
  and not exists (
    select 1
    from public.subscriptions s
    where s.user_id = u.id
      and s.plan_code = 'plus'
      and s.status in ('trialing', 'active')
  );
