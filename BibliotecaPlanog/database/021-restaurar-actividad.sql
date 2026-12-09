-- Preserve historical records without inventing activity timestamps.
alter table public.rh_activity_sessions add column if not exists last_activity timestamptz;
