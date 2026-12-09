alter table public.rh_provider_document_files add column if not exists archived_at timestamptz;
alter table public.rh_provider_document_files add column if not exists archived_by uuid;
