-- Add subscription plans + subscriptions to the current database.md schema.
-- Safe to run multiple times.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where id = auth.uid()
      and is_active = true
  );
$$;

grant execute on function public.is_admin() to anon, authenticated, service_role;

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
  user_id uuid not null references auth.users(id) on delete cascade,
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
  foreign key (user_id) references auth.users(id) on delete cascade;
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

create index if not exists subscription_plans_active_price_idx
  on public.subscription_plans (is_active, price_php);

create index if not exists subscriptions_user_updated_idx
  on public.subscriptions (user_id, updated_at desc);

create index if not exists subscriptions_status_period_idx
  on public.subscriptions (status, current_period_end desc);

drop trigger if exists set_subscription_plans_updated_at on public.subscription_plans;
create trigger set_subscription_plans_updated_at
  before update on public.subscription_plans
  for each row execute procedure public.set_updated_at();

drop trigger if exists set_subscriptions_updated_at on public.subscriptions;
create trigger set_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute procedure public.set_updated_at();

alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;

drop policy if exists subscription_plans_public_read on public.subscription_plans;
create policy subscription_plans_public_read
  on public.subscription_plans
  for select
  using (is_active = true);

drop policy if exists subscription_plans_admin_read on public.subscription_plans;
create policy subscription_plans_admin_read
  on public.subscription_plans
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists subscription_plans_admin_insert on public.subscription_plans;
create policy subscription_plans_admin_insert
  on public.subscription_plans
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists subscription_plans_admin_update on public.subscription_plans;
create policy subscription_plans_admin_update
  on public.subscription_plans
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists subscription_plans_admin_delete on public.subscription_plans;
create policy subscription_plans_admin_delete
  on public.subscription_plans
  for delete
  to authenticated
  using (public.is_admin());

drop policy if exists subscriptions_select_self_or_admin on public.subscriptions;
create policy subscriptions_select_self_or_admin
  on public.subscriptions
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists subscriptions_admin_insert on public.subscriptions;
create policy subscriptions_admin_insert
  on public.subscriptions
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists subscriptions_admin_update on public.subscriptions;
create policy subscriptions_admin_update
  on public.subscriptions
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists subscriptions_admin_delete on public.subscriptions;
create policy subscriptions_admin_delete
  on public.subscriptions
  for delete
  to authenticated
  using (public.is_admin());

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
    'A good starting point for trying the product.',
    0,
    'month',
    25,
    5,
    5,
    '["Limited AI searches","Basic RRL generation","APA references"]'::jsonb,
    true
  ),
  (
    'plus',
    'Plus',
    'Best for students working on a real thesis or capstone.',
    99,
    'month',
    250,
    40,
    50,
    '["More AI searches","More saved drafts","Better monthly usage"]'::jsonb,
    true
  ),
  (
    'premium',
    'Premium',
    'For heavier research workflows and near-unlimited use.',
    499,
    'month',
    null,
    null,
    null,
    '["Very high or unlimited usage","Unlimited saved drafts","Priority features"]'::jsonb,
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

-- Optional: if your admin login is not set up yet, add your account here.
-- Replace the values below with your real auth.users id and email.
--
-- insert into public.admin_users (id, email, full_name, is_active)
-- values ('YOUR_AUTH_USER_ID', 'you@example.com', 'Your Name', true)
-- on conflict (id) do update
-- set
--   email = excluded.email,
--   full_name = excluded.full_name,
--   is_active = excluded.is_active,
--   updated_at = now();
