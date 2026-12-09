begin;
alter table public.rh_activity_sessions add column if not exists active_now boolean not null default false;
alter table public.rh_activity_sessions add column if not exists logout_reason text;
create or replace function public.rh_activity_record(p_user uuid,p_session uuid,p_name text,p_username text,p_kind text)
returns boolean language plpgsql security definer set search_path=public as $$
declare meta jsonb;
begin
 select raw_app_meta_data into meta from auth.users where id=p_user;
 if meta is null or coalesce((meta->>'rh_portal')::boolean,false)=false or coalesce((meta->>'disabled')::boolean,false) then raise exception 'activity_access'; end if;
 if p_kind not in ('login','pulse','idle','logout') or p_session is null then raise exception 'activity_input'; end if;
 if p_kind<>'logout' and not exists(select 1 from auth.sessions where id=p_session and user_id=p_user) then return false; end if;
 if p_kind='logout' then
  update public.rh_activity_sessions set logout_at=now(),logout_reason='manual',active_now=false where session_id=p_session and user_id=p_user and logout_at is null;
  return true;
 end if;
 insert into public.rh_activity_sessions(session_id,user_id,name,username,login_at,last_activity,active_now)
 values(p_session,p_user,left(p_name,100),left(p_username,100),case when p_kind='login' then now() else null end,case when p_kind in ('login','pulse') then now() else null end,p_kind in ('login','pulse'))
 on conflict(session_id) do update set last_seen=now(),last_activity=case when p_kind in ('login','pulse') then now() else rh_activity_sessions.last_activity end,active_now=p_kind in ('login','pulse')
 where rh_activity_sessions.user_id=p_user and rh_activity_sessions.logout_at is null;
 return true;
end $$;
create or replace function public.rh_activity_report(p_admin uuid,p_from timestamptz,p_to timestamptz,p_user uuid,p_offset integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare meta jsonb; result jsonb;
begin
 select raw_app_meta_data into meta from auth.users where id=p_admin;
 if meta is null or coalesce((meta->>'rh_portal')::boolean,false)=false or coalesce((meta->>'disabled')::boolean,false) or meta->>'role' is distinct from 'admin' then raise exception 'activity_access'; end if;
 if p_offset<0 or p_offset>1000000 or p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '367 days' then raise exception 'activity_input'; end if;
 with filtered as(select a.*,exists(select 1 from auth.sessions s where s.id=a.session_id and s.user_id=a.user_id and (s.not_after is null or s.not_after>now())) as auth_session_exists from public.rh_activity_sessions a where greatest(a.last_seen,a.logout_at)>=p_from and a.detected_at<p_to and (p_user is null or a.user_id=p_user)),
 ranked as(select *,row_number() over(partition by user_id order by (logout_at is null and auth_session_exists and last_seen>now()-interval '3 minutes') desc,greatest(last_seen,logout_at) desc,session_id) as rn from filtered),
 visible as(select * from ranked where p_user is not null or rn=1),
 page as(select * from visible order by greatest(last_seen,logout_at) desc,session_id limit 100 offset p_offset)
 select jsonb_build_object('presence_version',3,'total',(select count(*) from visible),'recent',(select count(*) from visible where logout_at is null and auth_session_exists and last_seen>now()-interval '3 minutes'),'closed',(select count(*) from visible where logout_at is not null),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'server_time',now()) into result;
 return result;
end $$;
revoke all on function public.rh_activity_record(uuid,uuid,text,text,text),public.rh_activity_report(uuid,timestamptz,timestamptz,uuid,integer) from public,anon,authenticated;
grant execute on function public.rh_activity_record(uuid,uuid,text,text,text),public.rh_activity_report(uuid,timestamptz,timestamptz,uuid,integer) to service_role;
commit;
