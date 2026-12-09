-- Only a generic change signal; document tables remain exclusively service-role accessible.
begin;
create policy "rh_provider_document_signal_read" on realtime.messages
for select to authenticated
using (
  (select realtime.topic()) = 'rh:provider-documents:changed'
  and extension = 'broadcast'
  and (select auth.jwt()->'app_metadata'->>'rh_portal') = 'true'
  and coalesce((select auth.jwt()->'app_metadata'->>'disabled'), 'false') <> 'true'
  and (
    (select auth.jwt()->'app_metadata'->>'role') = 'admin'
    or (select auth.jwt()->'app_metadata'->>'provider_document_permission') in ('view','edit')
  )
);
create function public.rh_notify_provider_document_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'rh:provider-documents:changed', true);
  return null;
exception when others then
  -- A temporary notification failure must never block a document operation.
  raise warning 'RetailHub document notification failed: %', SQLSTATE;
  return null;
end;
$$;
revoke all on function public.rh_notify_provider_document_change() from public, anon, authenticated;
grant execute on function public.rh_notify_provider_document_change() to service_role;
create trigger rh_provider_documents_notify
after insert or update or delete on public.rh_provider_documents
for each row execute function public.rh_notify_provider_document_change();
create trigger rh_provider_document_files_notify
after insert or update or delete on public.rh_provider_document_files
for each row execute function public.rh_notify_provider_document_change();
commit;
