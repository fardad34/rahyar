create or replace function public.rahyar_cohort_route_choice(origin jsonb, destination jsonb, vehicle text, profile jsonb, options jsonb)
returns integer language plpgsql stable security definer set search_path='' set statement_timeout='3500ms' as $$
declare result integer;
begin
 if (select auth.uid()) is null or coalesce(((select auth.jwt())->>'is_anonymous')::boolean,false)
    or vehicle not in ('auto','truck') or jsonb_typeof(options)<>'array'
    or jsonb_array_length(options) not between 2 and 6 or length(options::text)>12000 then return null; end if;
 if exists(select 1 from jsonb_array_elements(options) o
           where jsonb_typeof(o)<>'array' or jsonb_array_length(o)<>6) then return null; end if;
 if exists(select 1 from jsonb_array_elements(options) o cross join lateral jsonb_array_elements(o) p
           where jsonb_typeof(p)<>'array' or jsonb_array_length(p)<>2
             or jsonb_typeof(p->0)<>'number' or jsonb_typeof(p->1)<>'number'
             or abs((p->>0)::float)>180 or abs((p->>1)::float)>90) then return null; end if;
 with choices as materialized (
   select i-1 as option,(coord->>0)::float as x,(coord->>1)::float as y,k
   from jsonb_array_elements(options) with ordinality o(line,i)
   cross join lateral jsonb_array_elements(line) with ordinality s(coord,k)
 ), bounds as (
   select jsonb_build_object('left',min(x)-0.03,'right',max(x)+0.03,'bottom',min(y)-0.01,'top',max(y)+0.01) as box
   from choices
 ), eligible as materialized (
   select j.id,j.user_id,j.data->'trace' as trace
   from public.rahyar_trip_journals j cross join bounds
   where j.debug_consent and j.status in ('completed','cancelled')
    and j.started_at>now()-interval '365 days'
    and j.data->>'vehicle'=vehicle
    and jsonb_typeof(j.data->'trace')='array'
    and jsonb_path_exists(j.data->'trace',
      '$[*] ? (@.coord[0] >= $left && @.coord[0] <= $right && @.coord[1] >= $bottom && @.coord[1] <= $top)',bounds.box,true)
   order by j.started_at desc limit 200
 ), positions as (
   select e.id,e.user_id,i,(v#>>'{coord,0}')::float x,(v#>>'{coord,1}')::float y,
     (v->>'time')::double precision as fix_time,v @> '{"gap":true}' as gap
   from eligible e cross join lateral jsonb_array_elements(e.trace) with ordinality p(v,i)
   where jsonb_typeof(v->'time')='number' and jsonb_typeof(v#>'{coord,0}')='number' and jsonb_typeof(v#>'{coord,1}')='number'
     and (v->'accuracy' is null or (jsonb_typeof(v->'accuracy')='number' and (v->>'accuracy')::float between 0 and 50))
 ), adjacent as (
   select *,lag(i) over trip as last_i,lag(fix_time) over trip as last_time,lag(x) over trip as last_x,lag(y) over trip as last_y
   from positions window trip as (partition by id order by i)
 ), continuous as (
   select *,sum(case when gap or last_i is null or i<>last_i+1 or fix_time-last_time not between 1 and 60000
      or power((x-last_x)*cos(radians(y)),2)+power(y-last_y,2)>power((fix_time-last_time)*0.06/111320,2)
      then 1 else 0 end) over(partition by id order by i) as run
   from adjacent
 ), hits as (
   select p.id,p.user_id,p.run,c.option,c.k,min(p.i) as seen,min(p.fix_time) as hit_time
   from continuous p join choices c on abs(p.y-c.y)<0.0019
      and abs(p.x-c.x)*greatest(0.15,cos(radians(c.y)))<0.0019
      and power(p.x-c.x,2)*power(greatest(0.15,cos(radians(c.y))),2)+power(p.y-c.y,2)<power(0.0019,2)
   group by p.id,p.user_id,p.run,c.option,c.k
 ), ordered as (
   select *,lag(seen) over(partition by id,run,option order by k) as previous
   from hits
 ), scores as (
   select id,user_id,option,min(hit_time) travelled_at,count(*) as score
   from ordered group by id,user_id,run,option
   having count(*)>=4 and max(k)-min(k)+1=count(*) and bool_and(previous is null or seen>previous)
 ), best as (
   select *,dense_rank() over(partition by id order by score desc) as rank
   from scores
 ), votes as (
   select id,user_id,min(option) as option,min(travelled_at) as travelled_at
   from best where rank=1 group by id,user_id having count(distinct option)=1
 ), deduplicated as (
   select *,lag(travelled_at) over(partition by user_id,option order by travelled_at,id) as previous
   from votes
 ), totals as (
   select option,count(*) as passages from deduplicated
   where previous is null or travelled_at-previous>300000
   group by option having count(*)>=2
 )
 select min(option)::integer into result from totals
 where passages=(select max(passages) from totals) having count(*)=1;
 return result;
exception when invalid_text_representation or invalid_parameter_value or numeric_value_out_of_range or query_canceled then return null;
end $$;
