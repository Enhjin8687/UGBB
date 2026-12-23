alter table public.organization_members
  drop constraint if exists organization_members_role_check;
alter table public.organization_members
  add constraint organization_members_role_check
  check (role in ('owner', 'admin', 'manager', 'accountant', 'worker', 'viewer'));

create or replace function public.create_organization(
  p_name text,
  p_registration_number text default null,
  p_phone text default null,
  p_email text default null,
  p_address text default null
)
returns uuid
language plpgsql
security definer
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
    name, registration_number, phone, email, address
  )
  values (
    btrim(p_name),
    nullif(btrim(coalesce(p_registration_number, '')), ''),
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_email, '')), ''),
    nullif(btrim(coalesce(p_address, '')), '')
  )
  returning id into v_organization_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_organization_id, v_user_id, 'owner');

  return v_organization_id;
end;
$$;

revoke all on function public.create_organization(text,text,text,text,text) from public, anon;
grant execute on function public.create_organization(text,text,text,text,text) to authenticated;

create or replace function private.has_org_role(target_org_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.organization_members as member
      where member.organization_id = target_org_id
        and member.user_id = (select auth.uid())
        and (
          member.role in ('owner', 'admin')
          or member.role = any(allowed_roles)
        )
    );
$$;

create or replace function private.can_manage_jobs(target_org_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select private.is_system_admin())
    or exists (
      select 1
      from public.organization_members as member
      where member.organization_id = target_org_id
        and member.user_id = (select auth.uid())
        and member.role in ('owner', 'admin', 'manager')
    );
$$;

create or replace function private.can_view_job(p_job_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select private.is_system_admin())
    or exists (
      select 1
      from public.jobs as job
      join public.organization_members as member
        on member.organization_id = job.organization_id
       and member.user_id = (select auth.uid())
      where job.id = p_job_id
        and member.role in ('owner', 'admin', 'manager', 'accountant')
    )
    or exists (
      select 1
      from public.job_workers as worker
      join public.employees as employee on employee.id = worker.employee_id
      where worker.job_id = p_job_id
        and employee.user_id = (select auth.uid())
    );
$$;