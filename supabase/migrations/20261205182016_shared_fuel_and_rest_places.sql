alter table public.rahyar_map_places
  drop constraint rahyar_map_places_kind_check,
  add constraint rahyar_map_places_kind_check check (kind in ('scale','truck','rest','parking','fuel'));

create policy map_place_driver_insert on public.rahyar_map_places
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and not coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false)
    and kind in ('fuel','rest')
  );
