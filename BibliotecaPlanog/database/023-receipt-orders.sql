create table if not exists public.rh_receipt_orders (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.rh_stores(id) on delete restrict,
 name text not null check (length(btrim(name)) between 1 and 120),
 data jsonb not null check (jsonb_typeof(data)='object' and jsonb_typeof(data->'items')='array'),
 revision bigint not null default 0 check(revision>=0),
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists rh_receipt_order_active_name on public.rh_receipt_orders(store_id,lower(name)) where not archived;
create index if not exists rh_receipt_orders_store_idx on public.rh_receipt_orders(store_id,archived,updated_at desc);
alter table public.rh_receipt_orders enable row level security;
revoke all on public.rh_receipt_orders from anon, authenticated;
grant select,insert,update,delete on public.rh_receipt_orders to service_role;
