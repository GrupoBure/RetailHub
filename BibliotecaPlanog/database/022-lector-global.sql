begin;

-- El lector global puede consultar el reporte, pero la función sigue cerrada
-- al público y solo puede invocarla la Edge Function con service_role.
create or replace function public.rh_activity_report(
 p_admin uuid,
 p_from timestamptz,
 p_to timestamptz,
 p_user uuid,
 p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare meta jsonb; result jsonb;
begin
 select raw_app_meta_data into meta from auth.users where id=p_admin;
 if meta is null
  or coalesce((meta->>'rh_portal')::boolean,false)=false
  or coalesce((meta->>'disabled')::boolean,false)
  or meta->>'role' not in ('admin','viewer')
 then raise exception 'activity_access';
 end if;
 if p_offset<0 or p_offset>1000000 or p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '367 days' then raise exception 'activity_input'; end if;
 with filtered as(
  select a.*,exists(select 1 from auth.sessions s where s.id=a.session_id and s.user_id=a.user_id and (s.not_after is null or s.not_after>now())) as auth_session_exists
  from public.rh_activity_sessions a
  where greatest(a.last_seen,a.logout_at)>=p_from and a.detected_at<p_to and (p_user is null or a.user_id=p_user)
 ),
 ranked as(
  select *,row_number() over(partition by user_id order by (logout_at is null and auth_session_exists and last_seen>now()-interval '3 minutes') desc,greatest(last_seen,logout_at) desc,session_id) as rn
  from filtered
 ),
 visible as(select * from ranked where p_user is not null or rn=1),
 page as(select * from visible order by greatest(last_seen,logout_at) desc,session_id limit 100 offset p_offset)
 select jsonb_build_object(
  'presence_version',3,
  'total',(select count(*) from visible),
  'recent',(select count(*) from visible where logout_at is null and auth_session_exists and last_seen>now()-interval '3 minutes'),
  'closed',(select count(*) from visible where logout_at is not null),
  'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
  'server_time',now()
 ) into result;
 return result;
end $$;

revoke all on function public.rh_activity_report(uuid,timestamptz,timestamptz,uuid,integer) from public,anon,authenticated;
grant execute on function public.rh_activity_report(uuid,timestamptz,timestamptz,uuid,integer) to service_role;

commit;
