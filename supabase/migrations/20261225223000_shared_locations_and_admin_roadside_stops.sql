alter table public.rahyar_map_places drop constraint rahyar_map_places_kind_check;
alter table public.rahyar_map_places add constraint rahyar_map_places_kind_check
  check (kind in ('scale','truck','rest','parking','fuel','restaurant','repair','shop','lodging','wash','other'));

drop policy map_place_driver_insert on public.rahyar_map_places;
create policy map_place_driver_insert on public.rahyar_map_places for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false)
    and kind in ('fuel','rest','restaurant','repair','shop','lodging','wash','other')
    and name <> 'Truck stop reported from road'
    and report_orientation is null
  );

create function public.rahyar_record_roadside_stop(stop_id uuid, lon double precision, lat double precision, travel_direction text, orientation text)
returns table(id uuid,name text,kind text,latitude double precision,longitude double precision,direction text,report_orientation text)
language plpgsql security invoker set search_path='' as $$
declare
 keep_id uuid;
begin
 if not exists(select 1 from public.rahyar_admins a where a.user_id=(select auth.uid())) then
   raise exception 'Administrator access is required' using errcode='42501';
 end if;
 if stop_id is null or lat is null or lon is null or lat not between -90 and 90 or lon not between -180 and 180
   or travel_direction is null or travel_direction not in ('Northbound','Eastbound','Southbound','Westbound')
   or orientation is null or orientation not in ('forward','return') then
   raise exception 'Invalid roadside stop' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(7692061);
 select p.id into keep_id from public.rahyar_map_places p
   where p.id=stop_id and p.name='Truck stop reported from road' and p.direction=travel_direction;
 if keep_id is null then
   insert into public.rahyar_map_places(id,name,kind,latitude,longitude,direction,report_orientation)
   values(stop_id,'Truck stop reported from road','rest',lat,lon,travel_direction,orientation);
   keep_id:=stop_id;
 end if;
 delete from public.rahyar_map_places p
   where p.id<>keep_id and p.name='Truck stop reported from road' and p.direction=travel_direction
   and 2*6371000*asin(least(1,sqrt(power(sin(radians(p.latitude-lat)/2),2)
   + cos(radians(lat))*cos(radians(p.latitude))*power(sin(radians(p.longitude-lon)/2),2)))) <= 200;
 return query select p.id,p.name,p.kind,p.latitude,p.longitude,p.direction,p.report_orientation
   from public.rahyar_map_places p where p.id=keep_id;
end $$;
revoke all on function public.rahyar_record_roadside_stop(uuid,double precision,double precision,text,text) from public, anon;
grant execute on function public.rahyar_record_roadside_stop(uuid,double precision,double precision,text,text) to authenticated;
