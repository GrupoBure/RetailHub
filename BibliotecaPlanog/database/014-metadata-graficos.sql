create table if not exists public.rh_graphic_metadata (
  key text primary key,
  uploaded_at timestamptz,
  edited_at timestamptz,
  downloads bigint not null default 0 check (downloads >= 0)
);

alter table public.rh_graphic_metadata enable row level security;
revoke all on public.rh_graphic_metadata from public, anon, authenticated;
grant select, insert, update on public.rh_graphic_metadata to service_role;

create or replace function public.rh_record_graphic_metadata(
  p_keys text[], p_operation text
) returns setof public.rh_graphic_metadata
language sql security invoker set search_path = ''
as $$
  insert into public.rh_graphic_metadata as m (key, uploaded_at, edited_at, downloads)
  select k, case when p_operation = 'upload' then now() end,
    case when p_operation = 'edit' or k like 'folder:%' then now() end,
    case when p_operation = 'download' then 1 else 0 end
  from (select distinct unnest(p_keys) as k) keys
  where p_operation in ('upload', 'edit', 'download')
  order by k
  on conflict (key) do update
  set uploaded_at = coalesce(m.uploaded_at, excluded.uploaded_at),
      edited_at = greatest(m.edited_at, excluded.edited_at),
      downloads = m.downloads + excluded.downloads
  returning m.*;
$$;

revoke all on function public.rh_record_graphic_metadata(text[], text) from public, anon, authenticated;
grant execute on function public.rh_record_graphic_metadata(text[], text) to service_role;
