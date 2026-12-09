-- Replace the unavailable Broadcast partition with a single protected invalidation row.
begin;
drop policy "rh_provider_document_signal_read" on realtime.messages;
create table public.rh_provider_document_signal (
 id boolean primary key default true check (id),
 version bigint not null default 0
);
insert into public.rh_provider_document_signal(id) values(true);
alter table public.rh_provider_document_signal enable row level security;
revoke all on public.rh_provider_document_signal from public, anon, authenticated;
grant select on public.rh_provider_document_signal to authenticated;
grant select, update on public.rh_provider_document_signal to service_role;
create policy "rh_provider_document_signal_read" on public.rh_provider_document_signal
for select to authenticated
using (
 (select auth.jwt()->'app_metadata'->>'rh_portal') = 'true'
 and coalesce((select auth.jwt()->'app_metadata'->>'disabled'), 'false') <> 'true'
 and ((select auth.jwt()->'app_metadata'->>'role') = 'admin'
 or (select auth.jwt()->'app_metadata'->>'provider_document_permission') in ('view','edit'))
);
create or replace function public.rh_notify_provider_document_change()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
 update public.rh_provider_document_signal set version=version+1 where id=true;
 return null;
exception when others then
 raise warning 'RetailHub document notification failed: %', SQLSTATE;
 return null;
end;
$$;
alter publication supabase_realtime add table public.rh_provider_document_signal;
commit;
