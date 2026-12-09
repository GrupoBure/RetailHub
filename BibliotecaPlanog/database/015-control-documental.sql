create table if not exists public.rh_provider_documents (
 id uuid primary key default gen_random_uuid(),
 project text not null check (length(project) between 1 and 160),
 provider text not null check (length(provider) between 1 and 160),
 description text not null default '' check (length(description)<=2000),
 closed boolean not null default false,
 closed_at timestamptz,
 closed_by uuid,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.rh_provider_document_files (
 id uuid primary key default gen_random_uuid(),
 row_id uuid not null references public.rh_provider_documents(id),
 slot text not null check (slot in ('quote','invoice','complement','payment','settlement','final_payment')),
 filename text not null,
 dropbox_id text not null,
 revision text not null,
 created_at timestamptz not null default now()
);
create index if not exists rh_provider_document_files_row on public.rh_provider_document_files(row_id);
alter table public.rh_provider_documents enable row level security;
alter table public.rh_provider_document_files enable row level security;
revoke all on public.rh_provider_documents, public.rh_provider_document_files from anon, authenticated;
grant select,insert,update,delete on public.rh_provider_documents, public.rh_provider_document_files to service_role;
