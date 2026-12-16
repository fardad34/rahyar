create policy map_place_owner_edit on public.rahyar_map_places
 for update to authenticated
 using (created_by=(select auth.uid()) and report_orientation is null and name<>'Truck stop reported from road')
 with check (created_by=(select auth.uid()) and report_orientation is null and name<>'Truck stop reported from road');
create policy map_place_owner_delete on public.rahyar_map_places
 for delete to authenticated
 using (created_by=(select auth.uid()) and report_orientation is null and name<>'Truck stop reported from road');

create function public.rahyar_editable_map_place_ids() returns setof uuid
language sql stable security definer set search_path='' as $$
 select p.id from public.rahyar_map_places p
 where (select auth.uid()) is not null and (
  exists(select 1 from public.rahyar_admins a where a.user_id=(select auth.uid()))
  or (p.created_by=(select auth.uid()) and p.report_orientation is null
      and p.name<>'Truck stop reported from road')
 );
$$;
revoke all on function public.rahyar_editable_map_place_ids() from public, anon;
grant execute on function public.rahyar_editable_map_place_ids() to authenticated;
