-- Apply after migrations 001/schema through 003. No customer rows are modified.
-- Enable PAYPAL_EVENT_AUDIT_ENABLED only after this migration is verified.
begin;
create table public.paypal_webhook_events (
 payment_mode text not null check (payment_mode in ('sandbox','live')),
 webhook_id text not null,
 event_id text not null,
 event_type text not null,
 payload_hash text not null,
 deliveries integer not null default 0,
 first_seen_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 primary key (payment_mode, webhook_id, event_id)
);
create table public.paypal_webhook_audit (
 id bigint generated always as identity primary key,
 payment_mode text not null,
 webhook_id text not null,
 event_id text not null,
 phase text not null check (phase in ('received','applied','failed')),
 created_at timestamptz not null default now(),
 foreign key (payment_mode,webhook_id,event_id)
 references public.paypal_webhook_events(payment_mode,webhook_id,event_id)
);
alter table public.paypal_webhook_events enable row level security;
alter table public.paypal_webhook_audit enable row level security;
revoke all on public.paypal_webhook_events, public.paypal_webhook_audit from public, anon, authenticated, service_role;
grant select on public.paypal_webhook_events, public.paypal_webhook_audit to service_role;
create function public.record_paypal_event(p_mode text, p_webhook text, p_event text, p_type text, p_hash text, p_phase text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare matched boolean;
begin
 if p_mode not in ('sandbox','live') or p_phase not in ('received','applied','failed')
    or p_webhook is null or length(p_webhook) not between 1 and 200
    or p_event is null or length(p_event) not between 1 and 200
    or p_type is null or length(p_type) not between 1 and 200
    or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
   raise exception 'Invalid PayPal event metadata';
 end if;
 if p_phase = 'received' then
   insert into public.paypal_webhook_events(payment_mode,webhook_id,event_id,event_type,payload_hash,deliveries)
   values(p_mode,p_webhook,p_event,p_type,p_hash,1)
   on conflict(payment_mode,webhook_id,event_id) do update
     set deliveries=public.paypal_webhook_events.deliveries+1, last_seen_at=now()
     where public.paypal_webhook_events.payload_hash=excluded.payload_hash
       and public.paypal_webhook_events.event_type=excluded.event_type;
   matched := found;
 else
   perform 1 from public.paypal_webhook_events
     where payment_mode=p_mode and webhook_id=p_webhook and event_id=p_event
       and event_type=p_type and payload_hash=p_hash for update;
   matched := found;
 end if;
 if not matched then raise exception 'PayPal event identity conflict'; end if;
 insert into public.paypal_webhook_audit(payment_mode,webhook_id,event_id,phase)
 values(p_mode,p_webhook,p_event,p_phase);
 return true;
end $$;
revoke all on function public.record_paypal_event(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_paypal_event(text,text,text,text,text,text) to service_role;
commit;
