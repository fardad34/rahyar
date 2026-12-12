create schema seelane_private;
revoke all on schema seelane_private from public, anon, authenticated;
create table seelane_private.beta_access (enabled boolean not null);
insert into seelane_private.beta_access values(false);
create table seelane_private.invites (
 id uuid primary key default gen_random_uuid(),
 code_hash text not null unique,
 label text not null,
 role text not null check (role in ('owner','tester')),
 used_by uuid references auth.users(id),
 revoked boolean not null default false
);
create unique index beta_one_tester_per_account on seelane_private.invites(used_by) where role='tester' and not revoked;
create table seelane_private.installations (
 proof_hash text primary key,
 invite uuid not null references seelane_private.invites(id),
 installed_at timestamptz not null default now()
);

create function public.seelane_beta_check(proof text default '') returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled', (select enabled from seelane_private.beta_access),
  'allowed', exists(select 1 from seelane_private.installations d join seelane_private.invites i on i.id=d.invite
   where length(proof)=64 and d.proof_hash=encode(sha256(convert_to(proof,'UTF8')),'hex') and not i.revoked));
$$;
revoke all on function public.seelane_beta_check(text) from public;
grant execute on function public.seelane_beta_check(text) to anon, authenticated;

create function public.seelane_beta_enter(code text, proof text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 account_id uuid := auth.uid();
 invitation seelane_private.invites;
 owner_email boolean;
begin
 if account_id is null or proof !~ '^[0-9a-f]{64}$' or not exists
  (select 1 from auth.users where id=account_id and email_confirmed_at is not null) then return false; end if;
 select exists(select 1 from auth.users u join rahyar_journal_private.admin_invites a on lower(u.email)=lower(a.email)
  where u.id=account_id) into owner_email;
 if owner_email and coalesce(code,'')='' then
  select * into invitation from seelane_private.invites where role='owner' and used_by=account_id and not revoked for update;
 elsif length(code)=32 then
  select * into invitation from seelane_private.invites
   where code_hash=encode(sha256(convert_to(lower(code),'UTF8')),'hex') and not revoked for update;
 else return false; end if;
 if invitation.id is null then return false; end if;
 if invitation.role='owner' then
  if not owner_email or (invitation.used_by is not null and invitation.used_by<>account_id) then return false; end if;
 else
  if invitation.used_by is not null or not (select enabled from seelane_private.beta_access) then return false; end if;
  if exists(select 1 from seelane_private.invites where role='tester' and used_by=account_id and not revoked) then return false; end if;
 end if;
 update seelane_private.invites set used_by=account_id where id=invitation.id;
 insert into seelane_private.installations(proof_hash,invite)
  values(encode(sha256(convert_to(proof,'UTF8')),'hex'),invitation.id);
 if invitation.role='owner' then
  insert into public.rahyar_admins(user_id) values(account_id) on conflict do nothing;
  update seelane_private.beta_access set enabled=true;
 end if;
 return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.seelane_beta_enter(text,text) from public, anon;
grant execute on function public.seelane_beta_enter(text,text) to authenticated;

create function public.seelane_beta_manage(action text, amount integer default 0, invite_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare codes jsonb:='[]'; code text; entry seelane_private.invites;
begin
 if not exists(select 1 from seelane_private.invites where role='owner' and used_by=auth.uid() and not revoked) then
  raise exception 'Owner activation is required' using errcode='42501';
 end if;
 if action='issue' and amount between 1 and 100 then
  for n in 1..amount loop
   code:=replace(gen_random_uuid()::text,'-','');
   insert into seelane_private.invites(code_hash,label,role)
    values(encode(sha256(convert_to(code,'UTF8')),'hex'),right(code,6),'tester') returning * into entry;
   codes:=codes||jsonb_build_array(jsonb_build_object('id',entry.id,'code',code));
  end loop;
  return codes;
 elsif action='revoke' then
  update seelane_private.invites set revoked=true where id=invite_id and role='tester';
 elsif action<>'list' then
  raise exception 'Invalid action' using errcode='22023';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'used',used_by is not null,'revoked',revoked))
  from seelane_private.invites where role='tester'),'[]'::jsonb);
end $$;
revoke all on function public.seelane_beta_manage(text,integer,uuid) from public, anon;
grant execute on function public.seelane_beta_manage(text,integer,uuid) to authenticated;
