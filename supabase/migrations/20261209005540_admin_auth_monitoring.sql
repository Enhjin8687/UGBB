create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_system_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select auth.uid() is not null
    and lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'enkhjin.u1@gmail.com';
$$;

create or replace function private.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.organization_members
      where organization_id = target_org_id
        and user_id = (select auth.uid())
    );
$$;

revoke all on function private.is_system_admin() from public, anon;
revoke all on function private.is_org_member(uuid) from public, anon;
grant execute on function private.is_system_admin() to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;

drop function if exists public.is_org_member(uuid) cascade;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null,
  role text not null check (role in ('manager', 'accountant', 'worker', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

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
      join public.profiles as profile on profile.id = member.user_id
      where member.organization_id = target_org_id
        and member.user_id = (select auth.uid())
        and (
          member.role = 'admin'
          or profile.role = any(allowed_roles)
        )
    );
$$;
revoke all on function private.has_org_role(uuid, text[]) from public, anon;
grant execute on function private.has_org_role(uuid, text[]) to authenticated;

create table public.system_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.error_notifications (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  source text not null,
  message text not null,
  stack text,
  route text,
  status text not null default 'new' check (status in ('new', 'reviewed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index system_logs_created_at_idx on public.system_logs(created_at desc);
create index error_notifications_status_created_at_idx on public.error_notifications(status, created_at desc);

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.system_logs enable row level security;
alter table public.error_notifications enable row level security;

revoke all on table public.profiles, public.system_logs, public.error_notifications from anon, authenticated;
grant select on table public.profiles to authenticated;
grant select on table public.system_logs, public.error_notifications to authenticated;

create policy profiles_select on public.profiles
for select to authenticated
using (id = (select auth.uid()) or (select private.is_system_admin()));

create policy system_logs_select on public.system_logs
for select to authenticated
using ((select private.is_system_admin()));

create policy error_notifications_select on public.error_notifications
for select to authenticated
using ((select private.is_system_admin()));

drop policy if exists organization_select on public.organizations;
drop policy if exists organization_update on public.organizations;
create policy organization_select on public.organizations
for select to authenticated
using ((select private.is_org_member(id)) or (select private.is_system_admin()));
create policy organization_update on public.organizations
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(id, array['manager']::text[]))
);

drop policy if exists organization_members_select on public.organization_members;
drop policy if exists organization_members_insert on public.organization_members;
drop policy if exists organization_members_update on public.organization_members;
drop policy if exists organization_members_delete on public.organization_members;
create policy organization_members_select on public.organization_members
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy organization_members_insert on public.organization_members
for insert to authenticated
with check ((select private.is_system_admin()));
create policy organization_members_update on public.organization_members
for update to authenticated
using ((select private.is_system_admin()))
with check ((select private.is_system_admin()));
create policy organization_members_delete on public.organization_members
for delete to authenticated
using ((select private.is_system_admin()));

drop policy if exists clients_all on public.clients;
create policy clients_select on public.clients
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy clients_insert on public.clients
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy clients_update on public.clients
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy clients_delete on public.clients
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists employees_all on public.employees;
create policy employees_select on public.employees
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy employees_insert on public.employees
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy employees_update on public.employees
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy employees_delete on public.employees
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists projects_all on public.projects;
create policy projects_select on public.projects
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy projects_insert on public.projects
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy projects_update on public.projects
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy projects_delete on public.projects
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists project_tasks_all on public.project_tasks;
create policy project_tasks_select on public.project_tasks
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy project_tasks_insert on public.project_tasks
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy project_tasks_update on public.project_tasks
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy project_tasks_delete on public.project_tasks
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists employee_assignments_all on public.employee_assignments;
create policy employee_assignments_select on public.employee_assignments
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy employee_assignments_insert on public.employee_assignments
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy employee_assignments_update on public.employee_assignments
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy employee_assignments_delete on public.employee_assignments
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists equipment_all on public.equipment;
create policy equipment_select on public.equipment
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy equipment_insert on public.equipment
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy equipment_update on public.equipment
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy equipment_delete on public.equipment
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists equipment_movements_all on public.equipment_movements;
create policy equipment_movements_select on public.equipment_movements
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy equipment_movements_insert on public.equipment_movements
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy equipment_movements_update on public.equipment_movements
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'worker']::text[]))
);
create policy equipment_movements_delete on public.equipment_movements
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists contracts_all on public.contracts;
create policy contracts_select on public.contracts
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy contracts_insert on public.contracts
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy contracts_update on public.contracts
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);
create policy contracts_delete on public.contracts
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists acts_all on public.acts;
create policy acts_select on public.acts
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy acts_insert on public.acts
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy acts_update on public.acts
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy acts_delete on public.acts
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists transactions_all on public.transactions;
create policy transactions_select on public.transactions
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy transactions_insert on public.transactions
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy transactions_update on public.transactions
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy transactions_delete on public.transactions
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists invoices_all on public.invoices;
create policy invoices_select on public.invoices
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));
create policy invoices_insert on public.invoices
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy invoices_update on public.invoices
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager', 'accountant']::text[]))
);
create policy invoices_delete on public.invoices
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
for select to authenticated
using ((select private.is_org_member(organization_id)) or (select private.is_system_admin()));

revoke all on table
  public.organizations,
  public.organization_members,
  public.clients,
  public.employees,
  public.projects,
  public.project_tasks,
  public.employee_assignments,
  public.equipment,
  public.equipment_movements,
  public.contracts,
  public.acts,
  public.transactions,
  public.invoices,
  public.audit_logs
from anon;

grant select, update on table public.organizations to authenticated;
grant select on table public.organization_members to authenticated;
grant select, insert, update, delete on table
  public.clients,
  public.employees,
  public.projects,
  public.project_tasks,
  public.employee_assignments,
  public.equipment,
  public.equipment_movements,
  public.contracts,
  public.acts,
  public.transactions,
  public.invoices
to authenticated;
grant select on table public.audit_logs to authenticated;