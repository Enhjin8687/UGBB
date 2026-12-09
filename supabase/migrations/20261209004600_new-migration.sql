create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_number text,
  phone text,
  email text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'manager', 'accountant', 'worker', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create or replace function public.is_org_member(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members
    where organization_id = target_org_id
      and user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  registration_number text,
  contact_name text,
  phone text,
  email text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  phone text,
  pay_type text not null default 'hourly' check (pay_type in ('fixed', 'hourly', 'project')),
  hourly_rate numeric(14,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  project_number text,
  name text not null,
  description text,
  status text not null default 'new_request' check (status in (
    'new_request',
    'quotation_pending',
    'contract_approved',
    'planned',
    'assigned',
    'in_progress',
    'completed',
    'act_pending',
    'act_signed',
    'invoice_created',
    'paid',
    'cancelled'
  )),
  estimated_revenue numeric(14,2) not null default 0,
  estimated_cost numeric(14,2) not null default 0,
  actual_revenue numeric(14,2) not null default 0,
  actual_cost numeric(14,2) not null default 0,
  planned_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done', 'cancelled')),
  assigned_employee_id uuid references public.employees(id) on delete set null,
  planned_start timestamptz,
  planned_end timestamptz,
  actual_start timestamptz,
  actual_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.employee_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  work_date date not null,
  hours numeric(7,2) not null default 0 check (hours >= 0),
  rate numeric(14,2) not null default 0 check (rate >= 0),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  category text,
  serial_number text,
  status text not null default 'available' check (status in ('available', 'reserved', 'in_use', 'maintenance', 'retired')),
  purchase_cost numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.equipment_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  movement_type text not null check (movement_type in ('checkout', 'return', 'transfer')),
  moved_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  contract_number text,
  title text not null,
  amount numeric(14,2) not null default 0,
  file_url text,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.acts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  act_number text,
  amount numeric(14,2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'pending_signature', 'signed', 'cancelled')),
  file_url text,
  pdf_hash text,
  signed_by uuid references auth.users(id) on delete set null,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  type text not null check (type in ('income', 'expense')),
  category text not null,
  account text not null check (account in ('cash', 'bank', 'receivable', 'payable', 'loan')),
  amount numeric(14,2) not null check (amount >= 0),
  transaction_date date not null,
  description text,
  reference text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  act_id uuid references public.acts(id) on delete set null,
  invoice_number text,
  status text not null default 'draft' check (status in ('draft', 'issued', 'cancelled', 'paid')),
  amount numeric(14,2) not null default 0,
  ebarimt_status text,
  ebarimt_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index clients_organization_id_idx on public.clients(organization_id);
create index employees_organization_id_idx on public.employees(organization_id);
create index projects_organization_id_idx on public.projects(organization_id);
create index projects_status_idx on public.projects(status);
create index project_tasks_project_id_idx on public.project_tasks(project_id);
create index employee_assignments_project_id_idx on public.employee_assignments(project_id);
create index transactions_organization_id_idx on public.transactions(organization_id);
create index transactions_project_id_idx on public.transactions(project_id);
create index acts_project_id_idx on public.acts(project_id);
create index invoices_project_id_idx on public.invoices(project_id);
create index audit_logs_organization_id_idx on public.audit_logs(organization_id);

create trigger organizations_updated_at before update on public.organizations
for each row execute function public.set_updated_at();
create trigger clients_updated_at before update on public.clients
for each row execute function public.set_updated_at();
create trigger employees_updated_at before update on public.employees
for each row execute function public.set_updated_at();
create trigger projects_updated_at before update on public.projects
for each row execute function public.set_updated_at();
create trigger project_tasks_updated_at before update on public.project_tasks
for each row execute function public.set_updated_at();
create trigger employee_assignments_updated_at before update on public.employee_assignments
for each row execute function public.set_updated_at();
create trigger equipment_updated_at before update on public.equipment
for each row execute function public.set_updated_at();
create trigger contracts_updated_at before update on public.contracts
for each row execute function public.set_updated_at();
create trigger acts_updated_at before update on public.acts
for each row execute function public.set_updated_at();
create trigger transactions_updated_at before update on public.transactions
for each row execute function public.set_updated_at();
create trigger invoices_updated_at before update on public.invoices
for each row execute function public.set_updated_at();

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.clients enable row level security;
alter table public.employees enable row level security;
alter table public.projects enable row level security;
alter table public.project_tasks enable row level security;
alter table public.employee_assignments enable row level security;
alter table public.equipment enable row level security;
alter table public.equipment_movements enable row level security;
alter table public.contracts enable row level security;
alter table public.acts enable row level security;
alter table public.transactions enable row level security;
alter table public.invoices enable row level security;
alter table public.audit_logs enable row level security;

create policy organization_select on public.organizations
for select using (public.is_org_member(id));
create policy organization_update on public.organizations
for update using (public.is_org_member(id));

create policy organization_members_select on public.organization_members
for select using (public.is_org_member(organization_id));
create policy organization_members_insert on public.organization_members
for insert with check (public.is_org_member(organization_id));
create policy organization_members_update on public.organization_members
for update using (public.is_org_member(organization_id));
create policy organization_members_delete on public.organization_members
for delete using (public.is_org_member(organization_id));

create policy clients_all on public.clients
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy employees_all on public.employees
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy projects_all on public.projects
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy project_tasks_all on public.project_tasks
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy employee_assignments_all on public.employee_assignments
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy equipment_all on public.equipment
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy equipment_movements_all on public.equipment_movements
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy contracts_all on public.contracts
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy acts_all on public.acts
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy transactions_all on public.transactions
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy invoices_all on public.invoices
for all using (public.is_org_member(organization_id))
with check (public.is_org_member(organization_id));

create policy audit_logs_select on public.audit_logs
for select using (public.is_org_member(organization_id));