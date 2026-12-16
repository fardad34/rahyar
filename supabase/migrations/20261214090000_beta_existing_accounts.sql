insert into seelane_private.invites(code_hash,label,role,used_by)
select encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),'owner','owner',a.user_id
from public.rahyar_admins a join auth.users u on u.id=a.user_id
where u.email_confirmed_at is not null and not exists (
 select 1 from seelane_private.invites i where i.used_by=a.user_id and i.role='owner' and not i.revoked
);

create or replace function public.seelane_beta_enter(code text, proof text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 account_id uuid := auth.uid();
 invitation seelane_private.invites;
 owner_email boolean;
begin
 if account_id is null or proof !~ '^[0-9a-f]{64}$' or not exists
  (select 1 from auth.users where id=account_id and email_confirmed_at is not null) then return false; end if;
 select exists(select 1 from auth.users u join rahyar_journal_private.admin_invites a on lower(u.email)=lower(a.email)
  where u.id=account_id) or exists(select 1 from public.rahyar_admins where user_id=account_id) into owner_email;
 if coalesce(code,'')='' then
  select i.* into invitation from seelane_private.invites i
   where i.used_by=account_id and not i.revoked and (i.role='tester' or owner_email)
   order by (i.role='owner') desc limit 1 for update;
 elsif length(code)=32 then
  select * into invitation from seelane_private.invites
   where code_hash=encode(sha256(convert_to(lower(code),'UTF8')),'hex') and not revoked for update;
 else return false; end if;
 if invitation.id is null then return false; end if;
 if invitation.role='owner' then
  if not owner_email or (invitation.used_by is not null and invitation.used_by<>account_id) then return false; end if;
 else
  if (invitation.used_by is not null and invitation.used_by<>account_id) or not (select enabled from seelane_private.beta_access) then return false; end if;
  if exists(select 1 from seelane_private.invites where role='tester' and used_by=account_id and not revoked and id<>invitation.id) then return false; end if;
 end if;
 update seelane_private.invites set used_by=account_id where id=invitation.id;
 insert into seelane_private.installations(proof_hash,invite)
  values(encode(sha256(convert_to(proof,'UTF8')),'hex'),invitation.id);
 if invitation.role='owner' then
  insert into public.rahyar_admins(user_id) values(account_id) on conflict do nothing;
  if coalesce(code,'')<>'' then update seelane_private.beta_access set enabled=true; end if;
 end if;
 return true;
exception when unique_violation then return false;
end $$;
