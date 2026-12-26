create table public.rahyar_saved_addresses (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  address jsonb,
  primary key (user_id, id),
  check (address is null or (jsonb_typeof(address) = 'object' and octet_length(address::text) <= 16384))
);

alter table public.rahyar_saved_addresses enable row level security;
revoke all on public.rahyar_saved_addresses from public, anon, authenticated;
grant select, insert, update on public.rahyar_saved_addresses to authenticated;

create policy own_saved_addresses on public.rahyar_saved_addresses
  for all to authenticated
  using (user_id = (select auth.uid()) and not coalesce((select auth.jwt())->>'is_anonymous' = 'true', false))
  with check (user_id = (select auth.uid()) and not coalesce((select auth.jwt())->>'is_anonymous' = 'true', false));
