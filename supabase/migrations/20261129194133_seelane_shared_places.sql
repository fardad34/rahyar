create table public.rahyar_map_places (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(btrim(name)) between 1 and 90),
 kind text not null check (kind in ('scale','truck','rest','parking')),
 latitude double precision not null check (latitude between -90 and 90),
 longitude double precision not null check (longitude between -180 and 180),
 direction text check (direction in ('Both','Northbound','Southbound','Eastbound','Westbound')),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.rahyar_map_places enable row level security;
revoke all on public.rahyar_map_places from anon, authenticated;
grant select(id,name,kind,latitude,longitude,direction,created_at) on public.rahyar_map_places to authenticated, anon;
grant insert(name,kind,latitude,longitude,direction), update(name,kind,latitude,longitude,direction), delete on public.rahyar_map_places to authenticated;
create policy map_place_read on public.rahyar_map_places for select to anon, authenticated using (true);
create policy map_place_admin_insert on public.rahyar_map_places for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.rahyar_admins where user_id=(select auth.uid()))
);
create policy map_place_admin_edit on public.rahyar_map_places for update to authenticated
 using (exists(select 1 from public.rahyar_admins where user_id=(select auth.uid())))
 with check (exists(select 1 from public.rahyar_admins where user_id=(select auth.uid())));
create policy map_place_admin_delete on public.rahyar_map_places for delete to authenticated
 using (exists(select 1 from public.rahyar_admins where user_id=(select auth.uid())));
