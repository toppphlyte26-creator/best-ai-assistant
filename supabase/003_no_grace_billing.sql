-- Apply to an existing database before deploying the no-grace backend.
-- No paid access is inferred/backfilled from the old active flag.
-- Missing deadlines force a fresh PayPal check; missing column fails closed.
alter table public.businesses add column if not exists paid_through timestamptz;
