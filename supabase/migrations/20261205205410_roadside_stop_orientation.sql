alter table public.rahyar_map_places
  add column report_orientation text check (report_orientation in ('forward','return','both'));

grant select(report_orientation) on public.rahyar_map_places to anon, authenticated;
grant insert(id,report_orientation) on public.rahyar_map_places to authenticated;

create policy map_place_own_truck_stop_delete on public.rahyar_map_places
  for delete to authenticated using (
    created_by = (select auth.uid())
    and kind = 'rest'
    and name = 'Truck stop reported from road'
    and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false)
  );
