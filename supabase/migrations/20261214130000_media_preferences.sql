create table public.rahyar_media_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  preference text not null check (preference in ('customRadio','podcasts','hiddenStations','youtubeLinks','repeatMode')),
  value jsonb not null check (octet_length(value::text) <= 131072),
  primary key (user_id, preference)
);
alter table public.rahyar_media_preferences enable row level security;
revoke all on public.rahyar_media_preferences from public, anon, authenticated;
grant select, insert, update on public.rahyar_media_preferences to authenticated;
create policy own_media_preferences on public.rahyar_media_preferences
  for all to authenticated
  using (user_id = (select auth.uid()) and not coalesce((select auth.jwt())->>'is_anonymous' = 'true', false))
  with check (user_id = (select auth.uid()) and not coalesce((select auth.jwt())->>'is_anonymous' = 'true', false));
