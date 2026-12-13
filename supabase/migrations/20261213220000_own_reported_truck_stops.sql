create function public.rahyar_own_reported_truck_stops()
returns table(id uuid, name text, kind text, latitude double precision, longitude double precision,
              direction text, report_orientation text)
language sql stable security definer set search_path='' as $$
  select p.id,p.name,p.kind,p.latitude,p.longitude,p.direction,p.report_orientation
  from public.rahyar_map_places p
  where p.created_by=(select auth.uid())
    and p.name='Truck stop reported from road'
    and p.kind='rest'
    and exists (select 1 from public.rahyar_admins a where a.user_id=(select auth.uid()))
  order by p.created_at desc
$$;

revoke all on function public.rahyar_own_reported_truck_stops() from public, anon;
grant execute on function public.rahyar_own_reported_truck_stops() to authenticated;
