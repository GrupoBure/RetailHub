create or replace function public.rh_commit_graphic_specs(p_expected text,p_value text,p_backup boolean default false)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare prior text;
begin
  select value into prior from public.rh_settings where key='graphics:specs' for update;
  if not found or prior is distinct from p_expected then return false; end if;
  if p_backup then
    insert into public.rh_settings(key,value) values('graphics:specs:backup:last-bulk',prior)
    on conflict(key) do update set value=excluded.value;
  end if;
  update public.rh_settings set value=p_value where key='graphics:specs';
  return true;
end;
$$;
revoke all on function public.rh_commit_graphic_specs(text,text,boolean) from public,anon,authenticated;
grant execute on function public.rh_commit_graphic_specs(text,text,boolean) to service_role;
