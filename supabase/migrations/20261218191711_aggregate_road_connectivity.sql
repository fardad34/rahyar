create schema rahyar_coverage_private;
revoke all on schema rahyar_coverage_private from public;
grant usage on schema rahyar_coverage_private to authenticated;

create table rahyar_coverage_private.observations (
  contributor uuid not null,
  x integer not null check (x between -9000 and 8999),
  y integer not null check (y between -4500 and 4499),
  seen_at timestamptz not null default now(),
  primary key (contributor, x, y)
);
alter table rahyar_coverage_private.observations enable row level security;
revoke all on rahyar_coverage_private.observations from public, anon, authenticated;
create index coverage_nearby_cells on rahyar_coverage_private.observations(x, y, seen_at);

create function rahyar_coverage_private.record_cells(cells jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  cell jsonb;
  cell_x integer;
  cell_y integer;
begin
  if caller is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  if jsonb_typeof(cells) is distinct from 'array' or octet_length(cells::text)>350 then
    raise exception 'Invalid coverage cells' using errcode='22023';
  end if;
  if jsonb_array_length(cells)>8 then
    raise exception 'Too many coverage cells' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rahyar_coverage:'||caller::text,0));
  delete from rahyar_coverage_private.observations where contributor=caller and seen_at<now()-interval '120 days';
  for cell in select value from jsonb_array_elements(cells) loop
    if jsonb_typeof(cell) is distinct from 'array' then continue; end if;
    if jsonb_array_length(cell)<>2 or coalesce(cell->>0,'') !~ '^-?[0-9]{1,4}$' or coalesce(cell->>1,'') !~ '^-?[0-9]{1,4}$' then continue; end if;
    cell_x := (cell->>0)::integer;
    cell_y := (cell->>1)::integer;
    if cell_x not between -9000 and 8999 or cell_y not between -4500 and 4499 then continue; end if;
    if not exists(select 1 from rahyar_coverage_private.observations o where o.contributor=caller and o.x=cell_x and o.y=cell_y)
      and (select count(*) from rahyar_coverage_private.observations o where o.contributor=caller)>=300 then
      raise exception 'Coverage storage limit reached' using errcode='P0001';
    end if;
    insert into rahyar_coverage_private.observations values(caller,cell_x,cell_y,now())
    on conflict (contributor,x,y) do update set seen_at=excluded.seen_at;
  end loop;
end $$;

create function rahyar_coverage_private.nearby_cells(p_x integer,p_y integer) returns table(x integer,y integer)
language sql stable security definer set search_path='' as $$
  select o.x,o.y from rahyar_coverage_private.observations o
  where auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false')<>'true'
    and p_x between -9000 and 8999 and p_y between -4500 and 4499
    and o.x between p_x-32 and p_x+32 and o.y between p_y-24 and p_y+24
    and o.seen_at>=now()-interval '120 days'
  group by o.x,o.y having count(*)>=3
  order by (o.x-p_x)^2+(o.y-p_y)^2
  limit 120
$$;

create function public.rahyar_record_coverage_cells(cells jsonb) returns void
language sql security invoker set search_path='' as $$ select rahyar_coverage_private.record_cells(cells) $$;
create function public.rahyar_nearby_coverage_cells(x integer,y integer) returns table(x_cell integer,y_cell integer)
language sql stable security invoker set search_path='' as $$ select * from rahyar_coverage_private.nearby_cells(x,y) $$;

revoke all on function rahyar_coverage_private.record_cells(jsonb),rahyar_coverage_private.nearby_cells(integer,integer),
  public.rahyar_record_coverage_cells(jsonb),public.rahyar_nearby_coverage_cells(integer,integer) from public,anon,authenticated;
grant execute on function rahyar_coverage_private.record_cells(jsonb),rahyar_coverage_private.nearby_cells(integer,integer),
  public.rahyar_record_coverage_cells(jsonb),public.rahyar_nearby_coverage_cells(integer,integer) to authenticated;
