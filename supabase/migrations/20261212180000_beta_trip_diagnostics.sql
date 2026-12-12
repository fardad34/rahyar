-- Diagnostics invitations use the existing tester role and leave the beta gate as configured.
alter table seelane_private.invites add column auto_diagnostics boolean not null default false;

create function public.rahyar_enroll_trip_diagnostics(code text) returns boolean
language plpgsql security definer set search_path='' as $$
declare account uuid := auth.uid();
begin
 if account is null or code !~ '^[0-9a-fA-F]{32}$' or not exists (
  select 1 from auth.users where id=account and email_confirmed_at is not null
 ) then return false; end if;
 update seelane_private.invites
 set used_by=account
 where code_hash=encode(sha256(convert_to(lower(code),'UTF8')),'hex')
   and role='tester' and auto_diagnostics and not revoked and (used_by is null or used_by=account);
 return found;
exception when unique_violation then return false;
end $$;
revoke all on function public.rahyar_enroll_trip_diagnostics(text) from public, anon;
grant execute on function public.rahyar_enroll_trip_diagnostics(text) to authenticated;

create function public.rahyar_automatic_trip_diagnostics() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rahyar_admins where user_id=auth.uid())
 or exists(select 1 from seelane_private.invites
   where used_by=auth.uid() and role='tester' and auto_diagnostics and not revoked);
$$;
revoke all on function public.rahyar_automatic_trip_diagnostics() from public, anon;
grant execute on function public.rahyar_automatic_trip_diagnostics() to authenticated;

-- Return an option index only. Raw tracks, endpoints, and vote counts stay private.
create function public.rahyar_cohort_route_choice(origin jsonb, destination jsonb, vehicle text, profile jsonb, options jsonb)
returns integer language plpgsql stable security definer set search_path='' set statement_timeout='3500ms' as $$
declare result integer;
begin
 if not public.rahyar_automatic_trip_diagnostics() or vehicle not in ('auto','truck')
    or jsonb_typeof(options) <> 'array' or jsonb_array_length(options) not between 2 and 6
    or length(options::text)>12000 then return null; end if;
 if exists(select 1 from jsonb_array_elements(options) o
           where jsonb_typeof(o)<>'array' or jsonb_array_length(o)<>6) then return null; end if;
 with eligible as materialized (
   select j.user_id, j.data->'trace' as trace
   from public.rahyar_trip_journals j
   where j.user_id<>auth.uid() and j.debug_consent and j.status='completed'
    and j.started_at>now()-interval '120 days'
    and j.data->>'vehicle'=vehicle
    and coalesce(j.data->'profile','null'::jsonb)=coalesce(profile,'null'::jsonb)
    and coalesce(j.data->>'partialStart','false')='false'
    and abs((j.data#>>'{origin,coord,0}')::float - (origin->>0)::float)<0.03
    and abs((j.data#>>'{origin,coord,1}')::float - (origin->>1)::float)<0.02
    and abs((j.data#>>'{destination,coord,0}')::float - (destination->>0)::float)<0.014
    and abs((j.data#>>'{destination,coord,1}')::float - (destination->>1)::float)<0.009
   order by j.started_at desc
   limit 60
 ), points as materialized (
   select e.user_id,(v->'coord'->>0)::float as x,(v->'coord'->>1)::float as y
   from eligible e cross join lateral jsonb_array_elements(e.trace) with ordinality p(v,i)
   where jsonb_array_length(e.trace)>=6 and not e.trace @> '[{"gap":true}]'
     and (i-1)%greatest(1,jsonb_array_length(e.trace)/250)=0
 ), choices as (
   select i-1 as option,(coord->>0)::float as x,(coord->>1)::float as y,k
   from jsonb_array_elements(options) with ordinality o(line,i)
   cross join lateral jsonb_array_elements(line) with ordinality s(coord,k)
 ), matches as (
   select p.user_id,c.option,count(distinct c.k) as score
   from points p join choices c on abs(p.y-c.y)<0.009
      and abs(p.x-c.x)*greatest(0.15,cos(radians(c.y)))<0.009
   group by p.user_id,c.option
 ), ranks as (
   select *,dense_rank() over(partition by user_id order by score desc) as rank
   from matches where score>=5
 ), votes as (
   select min(option) as option from ranks where rank=1 group by user_id having count(*)=1
 )
 select option::integer into result from votes group by option
 having count(*)>=3 order by count(*) desc,option limit 1;
 return result;
exception when invalid_text_representation or invalid_parameter_value or numeric_value_out_of_range then return null;
end $$;
revoke all on function public.rahyar_cohort_route_choice(jsonb,jsonb,text,jsonb,jsonb) from public, anon;
grant execute on function public.rahyar_cohort_route_choice(jsonb,jsonb,text,jsonb,jsonb) to authenticated;
