create or replace function public.rahyar_cohort_route_choice(origin jsonb, destination jsonb, vehicle text, profile jsonb, options jsonb)
returns integer language plpgsql stable security definer set search_path='' set statement_timeout='3500ms' as $$
declare result integer;
begin
 if (select auth.uid()) is null or coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false)
    or vehicle not in ('auto','truck') or jsonb_typeof(options)<>'array'
    or jsonb_array_length(options) not between 2 and 6 or length(options::text)>12000 then return null; end if;
 if exists(select 1 from jsonb_array_elements(options) o
           where jsonb_typeof(o)<>'array' or jsonb_array_length(o)<>6) then return null; end if;
 with eligible as materialized (
   select j.id,j.user_id,j.data->'trace' as trace
   from public.rahyar_trip_journals j
   where j.debug_consent and j.status='completed'
    and j.started_at>now()-interval '120 days'
    and j.data->>'vehicle'=vehicle
    and coalesce(j.data->'profile','null'::jsonb)=coalesce(profile,'null'::jsonb)
    and (
      (abs((j.data#>>'{destination,coord,0}')::float - (destination->>0)::float)<0.12
       and abs((j.data#>>'{destination,coord,1}')::float - (destination->>1)::float)<0.08)
      or (abs((j.data#>>'{origin,coord,0}')::float - (origin->>0)::float)<0.12
       and abs((j.data#>>'{origin,coord,1}')::float - (origin->>1)::float)<0.08)
    )
    and jsonb_typeof(j.data->'trace')='array'
   order by j.started_at desc limit 100
 ), choices as materialized (
   select i-1 as option,(coord->>0)::float as x,(coord->>1)::float as y,k
   from jsonb_array_elements(options) with ordinality o(line,i)
   cross join lateral jsonb_array_elements(line) with ordinality s(coord,k)
 ), fixes as (
   select e.id,e.user_id,c.option,c.k,min(i) as seen
   from eligible e cross join lateral jsonb_array_elements(e.trace) with ordinality p(v,i)
   join choices c on abs((v#>>'{coord,1}')::float-c.y)<0.003
      and abs((v#>>'{coord,0}')::float-c.x)*greatest(0.15,cos(radians(c.y)))<0.003
   where not v @> '{"gap":true}'
   group by e.id,e.user_id,c.option,c.k
 ), ordered as (
   select *,lag(seen) over(partition by id,option order by k) as previous
   from fixes
 ), scores as (
   select id,user_id,option,count(*) as score
   from ordered group by id,user_id,option
   having count(*)>=4 and bool_and(previous is null or seen>previous)
 ), ranks as (
   select *,dense_rank() over(partition by id order by score desc) as rank
   from scores
 ), votes as (
   select id,user_id,min(option) as option from ranks where rank=1 group by id,user_id having count(*)=1
 ), repeated as (
   select user_id,option,count(*) trips from votes group by user_id,option having count(*)>=3
 )
 select option::integer into result from repeated group by option order by sum(trips) desc,option limit 1;
 return result;
exception when invalid_text_representation or invalid_parameter_value or numeric_value_out_of_range then return null;
end $$;
