-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.admin_users (
  id uuid NOT NULL,
  email text NOT NULL UNIQUE,
  full_name text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT admin_users_pkey PRIMARY KEY (id),
  CONSTRAINT admin_users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id)
);
CREATE TABLE public.chat_threads (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  query text,
  year_from text,
  year_to text,
  conversation jsonb NOT NULL DEFAULT '[]'::jsonb,
  papers jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_ids ARRAY NOT NULL DEFAULT '{}'::text[],
  rrl text,
  reference_list ARRAY NOT NULL DEFAULT '{}'::text[],
  assistant_message text,
  suggested_themes ARRAY NOT NULL DEFAULT '{}'::text[],
  research_gaps ARRAY NOT NULL DEFAULT '{}'::text[],
  next_step text,
  used_ai boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  research_state jsonb,
  CONSTRAINT chat_threads_pkey PRIMARY KEY (id),
  CONSTRAINT chat_threads_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.papers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  external_id text NOT NULL,
  source text NOT NULL CHECK (source = ANY (ARRAY['semantic_scholar'::text, 'openalex'::text])),
  title text NOT NULL,
  authors ARRAY DEFAULT '{}'::text[],
  year integer,
  abstract text,
  doi text,
  url text,
  open_access boolean DEFAULT false,
  citation_count integer DEFAULT 0,
  journal text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT papers_pkey PRIMARY KEY (id)
);
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  name text,
  email text,
  avatar_url text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id)
);
CREATE TABLE public.saved_rrl_papers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  rrl_id uuid NOT NULL,
  paper_id uuid NOT NULL,
  CONSTRAINT saved_rrl_papers_pkey PRIMARY KEY (id),
  CONSTRAINT saved_rrl_papers_rrl_id_fkey FOREIGN KEY (rrl_id) REFERENCES public.saved_rrls(id),
  CONSTRAINT saved_rrl_papers_paper_id_fkey FOREIGN KEY (paper_id) REFERENCES public.papers(id)
);
CREATE TABLE public.saved_rrls (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  topic text NOT NULL,
  rrl_text text NOT NULL,
  reference_list ARRAY DEFAULT '{}'::text[],
  used_ai boolean DEFAULT false,
  paper_count integer DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT saved_rrls_pkey PRIMARY KEY (id),
  CONSTRAINT saved_rrls_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.search_history (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  query text NOT NULL,
  result_count integer DEFAULT 0,
  searched_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT search_history_pkey PRIMARY KEY (id),
  CONSTRAINT search_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.user_feedback (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email text,
  name text,
  category text NOT NULL CHECK (category = ANY (ARRAY['general'::text, 'feature'::text, 'bug'::text, 'recommendation'::text])),
  message text NOT NULL CHECK (char_length(message) >= 10 AND char_length(message) <= 3000),
  recommendation text CHECK (recommendation IS NULL OR char_length(recommendation) <= 1500),
  page_path text,
  status text NOT NULL DEFAULT 'new'::text CHECK (status = ANY (ARRAY['new'::text, 'reviewed'::text, 'planned'::text, 'closed'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  attachment_bucket text CHECK (attachment_bucket IS NULL OR attachment_bucket = 'feedback-attachments'::text),
  attachment_path text,
  attachment_name text,
  attachment_type text CHECK (attachment_type IS NULL OR (attachment_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/webp'::text]))),
  attachment_size integer CHECK (attachment_size IS NULL OR attachment_size > 0 AND attachment_size <= 5242880),
  CONSTRAINT user_feedback_pkey PRIMARY KEY (id),
  CONSTRAINT user_feedback_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.subscription_plans (
  code text NOT NULL,
  name text NOT NULL,
  description text,
  price_php numeric(10,2) NOT NULL DEFAULT 0,
  billing_interval text NOT NULL DEFAULT 'month'::text CHECK (billing_interval = ANY (ARRAY['month'::text, 'year'::text, 'lifetime'::text])),
  search_limit integer,
  rrl_limit integer,
  saved_draft_limit integer,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT subscription_plans_pkey PRIMARY KEY (code)
);
CREATE TABLE public.subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  plan_name text NOT NULL,
  status text NOT NULL DEFAULT 'active'::text CHECK (status = ANY (ARRAY['trialing'::text, 'active'::text, 'past_due'::text, 'canceled'::text, 'expired'::text, 'paused'::text])),
  billing_interval text NOT NULL DEFAULT 'month'::text CHECK (billing_interval = ANY (ARRAY['month'::text, 'year'::text, 'lifetime'::text])),
  amount_php numeric(10,2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'PHP'::text,
  started_at timestamp with time zone NOT NULL DEFAULT now(),
  current_period_start timestamp with time zone NOT NULL DEFAULT now(),
  current_period_end timestamp with time zone,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  canceled_at timestamp with time zone,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_pkey PRIMARY KEY (id),
  CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
  CONSTRAINT subscriptions_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES public.subscription_plans(code)
);
