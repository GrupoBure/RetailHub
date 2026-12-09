-- Scheduled sign-out only: no users, permissions or documents are deleted.
begin;
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
-- Cron runs at 06:00 UTC (00:00 Mexico City).
select cron.schedule('retailhub-cierre-medianoche',case when current_setting('cron.timezone',true)='America/Mexico_City' then '0 0 * * *' else '0 6 * * *' end,$job$
with revoked as (
 delete from auth.sessions s using auth.users u
 where s.user_id=u.id
 and u.raw_app_meta_data->>'rh_portal'='true'
 and lower(u.email) not in ('victor@usuarios.retailhub.invalid','itzel@usuarios.retailhub.invalid')
 and s.created_at < (date_trunc('day',now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City')
 and extract(hour from now() at time zone 'America/Mexico_City')=0
 returning s.id,s.user_id
)
update public.rh_activity_sessions a
set logout_at=now(),logout_reason='midnight',active_now=false
from revoked r where a.session_id=r.id and a.user_id=r.user_id and a.logout_at is null;
$job$);
commit;
