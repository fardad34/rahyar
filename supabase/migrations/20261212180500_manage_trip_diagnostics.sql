create function public.rahyar_manage_trip_diagnostics(action text, invite_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.rahyar_admins where user_id=auth.uid()) then
  raise exception 'Administrator access is required' using errcode='42501';
 end if;
 if action='revoke' then
  update seelane_private.invites set revoked=true
  where id=invite_id and role='tester' and auto_diagnostics;
 elsif action<>'list' then
  raise exception 'Invalid action' using errcode='22023';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'used',used_by is not null,'revoked',revoked))
  from seelane_private.invites where role='tester' and auto_diagnostics),'[]'::jsonb);
end $$;
revoke all on function public.rahyar_manage_trip_diagnostics(text,uuid) from public, anon;
grant execute on function public.rahyar_manage_trip_diagnostics(text,uuid) to authenticated;
