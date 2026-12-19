-- Only for an existing installation created before plan selection was added.
alter table public.businesses add column if not exists plan_key text check (plan_key in ('founding','starter','growth','enterprise'));
alter table public.businesses add column if not exists paypal_plan_id text;
