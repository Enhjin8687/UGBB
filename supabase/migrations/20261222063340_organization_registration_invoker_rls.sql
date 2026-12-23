alter table public.organizations
  add column if not exists created_by uuid references auth.users(id) on delete set null;

drop policy if exists organization_select on public.organizations;
create policy organization_select on public.organizations
for select to authenticated
using (
  created_by = (select auth.uid())
  or (select private.is_org_member(id))
  or (select private.is_system_admin())
);

create policy organization_insert on public.organizations
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and nullif((select auth.jwt() ->> 'email'), '') is not null
  and lower(coalesce((select auth.jwt() ->> 'is_anonymous'), 'false')) <> 'true'
);

grant insert on table public.organizations to authenticated;

drop policy if exists organization_members_insert on public.organization_members;
create policy organization_members_insert on public.organization_members
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (
    user_id = (select auth.uid())
    and role = 'owner'
    and exists (
      select 1
      from public.organizations as organization
      where organization.id = organization_id
        and organization.created_by = (select auth.uid())
    )
  )
);

grant insert on table public.organization_members to authenticated;

create or replace function public.create_organization(
  p_name text,
  p_registration_number text default null,
  p_phone text default null,
  p_email text default null,
  p_address text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_organization_id uuid;
begin
  if v_user_id is null
    or nullif((select auth.jwt() ->> 'email'), '') is null
    or lower(coalesce((select auth.jwt() ->> 'is_anonymous'), 'false')) = 'true'
  then
    raise exception 'AUTHENTICATED_EMAIL_REQUIRED';
  end if;

  if length(btrim(coalesce(p_name, ''))) < 2 or length(btrim(p_name)) > 160 then
    raise exception 'ORGANIZATION_NAME_REQUIRED';
  end if;

  insert into public.organizations (
    name, registration_number, phone, email, address, created_by
  )
  values (
    btrim(p_name),
    nullif(btrim(coalesce(p_registration_number, '')), ''),
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_email, '')), ''),
    nullif(btrim(coalesce(p_address, '')), ''),
    v_user_id
  )
  returning id into v_organization_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_organization_id, v_user_id, 'owner');

  return v_organization_id;
end;
$$;

revoke all on function public.create_organization(text,text,text,text,text) from public, anon;
grant execute on function public.create_organization(text,text,text,text,text) to authenticated;