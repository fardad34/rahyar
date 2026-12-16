create function public.rahyar_tester_diagnostics_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare summary jsonb;
begin
 if not exists(select 1 from public.rahyar_admins a where a.user_id=(select auth.uid())) then
  raise exception 'Administrator required' using errcode='42501';
 end if;
 with testers as (
  select distinct used_by from seelane_private.invites
  where role='tester' and not revoked and auto_diagnostics and used_by is not null
 ), reports as (
  select j.id,j.user_id,j.updated_at,j.status,j.data
  from public.rahyar_trip_journals j join testers t on t.used_by=j.user_id
  where j.debug_consent
 ), recent as (
  select * from reports order by updated_at desc limit 25
 )
 select jsonb_build_object(
  'testers',(select count(*) from testers),
  'reporting_accounts',(select count(distinct user_id) from reports),
  'reports',(select count(*) from reports),
  'latest',(select max(updated_at) from reports),
  'recent',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'at',updated_at,'status',status,'build',data->>'appCommit',
   'gps_gaps',(select count(*) from jsonb_array_elements(
     case when jsonb_typeof(data->'trace')='array' then data->'trace' else '[]'::jsonb end) p where p @> '{"gap":true}'),
   'routing_events',(select jsonb_agg(jsonb_build_object('at',event->>'at','reason',left(event->>'reason',120)))
     from (select event from jsonb_array_elements(
       case when jsonb_typeof(data->'routeChanges')='array' then data->'routeChanges' else '[]'::jsonb end) event limit 40) events)
  ) order by updated_at desc) from recent),'[]'::jsonb)
 ) into summary;
 return summary;
end $$;
revoke all on function public.rahyar_tester_diagnostics_summary() from public, anon;
grant execute on function public.rahyar_tester_diagnostics_summary() to authenticated;
