-- Run once in a new Supabase project. Never expose the secret/service-role key.
create extension if not exists pgcrypto;
create table public.businesses (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 100),
 origin text not null, hours text not null, zips text not null, rules text not null,
 notification_email text not null,
 subscription_id text unique,
 plan_key text check (plan_key in ('founding','starter','growth','enterprise')),
 paypal_plan_id text,
 billing_status text not null default 'NOT_CONFIGURED',
 active boolean not null default false,
 billing_hold boolean not null default false,
 billing_checked_at timestamptz,
 paid_through timestamptz,
 created_at timestamptz not null default now()
);
create table public.leads (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 request_id uuid not null,
 name text not null, phone text not null, address text not null, message text not null,
 notification_status text not null default 'pending' check(notification_status in ('pending','sent','failed')),
 created_at timestamptz not null default now(),
 unique(business_id, request_id)
);
create index leads_business_created on public.leads(business_id,created_at desc);
create table public.request_limits (
 key text primary key, hits integer not null, expires_at timestamptz not null
);
alter table public.businesses enable row level security;
alter table public.leads enable row level security;
alter table public.request_limits enable row level security;
-- Browser clients cannot modify profiles, subscriptions, rate limits, or leads directly.
revoke all on public.businesses, public.leads, public.request_limits from anon, authenticated;
grant select on public.businesses, public.leads to authenticated;
create policy owner_business_read on public.businesses for select to authenticated using (owner_id = auth.uid());
create policy owner_lead_read on public.leads for select to authenticated using (
 exists(select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid())
);
grant all on public.businesses, public.leads, public.request_limits to service_role;
create or replace function public.consume_limit(p_key text, p_limit integer, p_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
 if p_limit < 1 or p_seconds < 1 then return false; end if;
 insert into public.request_limits(key, hits, expires_at) values (p_key, 1, now() + make_interval(secs => p_seconds))
 on conflict (key) do update set
 hits = case when public.request_limits.expires_at <= now() then 1 else public.request_limits.hits + 1 end,
 expires_at = case when public.request_limits.expires_at <= now() then now() + make_interval(secs => p_seconds) else public.request_limits.expires_at end
 returning hits into n;
 return n <= p_limit;
end $$;
revoke all on function public.consume_limit(text,integer,integer) from public, anon, authenticated;
grant execute on function public.consume_limit(text,integer,integer) to service_role;
-- Maintenance: periodically remove expired rate buckets; choose/document a lead-retention
-- policy and delete old leads accordingly. Owners can also delete leads in the dashboard.
