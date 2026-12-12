create table seelane_private.assistant_daily_usage (
  account uuid not null references auth.users(id) on delete cascade,
  utc_day date not null,
  requests integer not null,
  primary key (account, utc_day)
);
alter table seelane_private.assistant_daily_usage enable row level security;

create function public.rahyar_claim_assistant_request() returns integer
language plpgsql security definer set search_path='' as $$
declare used integer;
begin
  if auth.uid() is null or not public.rahyar_automatic_trip_diagnostics() then
    return -2;
  end if;

  insert into seelane_private.assistant_daily_usage as usage(account, utc_day, requests)
  values (auth.uid(), (now() at time zone 'UTC')::date, 1)
  on conflict (account, utc_day) do update set requests=usage.requests+1
    where usage.requests<30
  returning requests into used;

  return coalesce(30-used, -1);
end $$;

revoke all on function public.rahyar_claim_assistant_request() from public, anon;
grant execute on function public.rahyar_claim_assistant_request() to authenticated;
