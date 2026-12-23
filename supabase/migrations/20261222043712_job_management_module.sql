alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('owner', 'admin', 'manager', 'accountant', 'worker', 'viewer'));

create table public.job_sequences (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  year integer not null,
  last_number integer not null default 0,
  unique (organization_id, year)
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  display_id text not null,
  location text not null,
  work_date date not null,
  work_description text not null,
  name text,
  has_production boolean not null default false,
  has_repair boolean not null default false,
  has_transport boolean not null default false,
  has_installation boolean not null default false,
  has_electrical boolean not null default false,
  manual_completed boolean not null default false,
  revenue numeric(14,2),
  client_id uuid references public.clients(id) on delete set null,
  responsible_employee_id uuid references public.employees(id) on delete set null,
  description text,
  job_status text not null default 'REGISTERED'
    check (job_status in ('REGISTERED','PRE_BUDGET','ORDER_CONFIRMED','IN_PROGRESS','FINAL_CALCULATED','ACT','INVOICE','RECEIPT','PAYMENT','CLOSED')),
  execution_status text not null default 'NOT_STARTED'
    check (execution_status in ('NOT_STARTED','IN_PROGRESS','COMPLETED')),
  progress_percent numeric(5,2) not null default 0,
  final_calculation_status text not null default 'DRAFT'
    check (final_calculation_status in ('DRAFT','APPROVED')),
  act_status text not null default 'PENDING'
    check (act_status in ('PENDING','APPROVED','NOT_REQUIRED')),
  invoice_status text not null default 'NOT_SENT'
    check (invoice_status in ('NOT_SENT','SENT','NOT_REQUIRED')),
  receipt_status text not null default 'NOT_REGISTERED'
    check (receipt_status in ('NOT_REGISTERED','REGISTERED','NOT_REQUIRED')),
  payment_status text not null default 'UNPAID'
    check (payment_status in ('UNPAID','PARTIALLY_PAID','PAID')),
  closed_at timestamptz,
  reopen_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, display_id)
);

create table public.job_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  task_type text not null check (task_type in ('PRODUCTION','REPAIR','TRANSPORT','INSTALLATION','ELECTRICAL')),
  status text not null default 'NOT_STARTED' check (status in ('NOT_STARTED','IN_PROGRESS','COMPLETED')),
  transport_status text check (transport_status in ('PENDING','DELIVERED','RETURNED')),
  requires_return boolean not null default false,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, task_type)
);

create table public.job_materials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  task_id uuid references public.job_tasks(id) on delete set null,
  name text not null,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  quantity numeric(12,3) not null check (quantity >= 0),
  total_cost numeric(14,2) generated always as (unit_price * quantity) stored,
  status text not null default 'NOT_STARTED' check (status in ('NOT_STARTED','IN_PROGRESS','COMPLETED')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.job_workers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizationS(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  employee_name text not null,
  role_description text,
  work_date date not null,
  worked_hours numeric(7,2) check (worked_hours >= 0),
  daily_rate numeric(14,2),
  fixed_amount numeric(14,2),
  hourly_rate numeric(14,2),
  calculation_type text not null check (calculation_type in ('HOURLY','DAILY','FIXED')),
  total_pay numeric(14,2),
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint job_workers_amount_check check (
    (calculation_type = 'HOURLY' and worked_hours is not null and hourly_rate is not null)
    or (calculation_type = 'DAILY' and work_date is not null and daily_rate is not null)
    or (calculation_type = 'FIXED' and fixed_amount is not null)
  )
);

create table public.job_work_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  worker_id uuid not null references public.job_workers(id) on delete cascade,
  task_id uuid references public.job_tasks(id) on delete set null,
  work_date date not null,
  worked_hours numeric(7,2) not null check (worked_hours >= 0),
  role_description text,
  description text,
  created_at timestamptz not null default now()
);

create table public.job_cost_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  category text not null check (category in ('MATERIAL','LABOR','TRANSPORT','OTHER')),
  is_estimated boolean not null,
  amount numeric(14,2) not null check (amount >= 0),
  description text,
  source_type text,
  source_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (job_id, source_type, source_id)
);

create table public.job_calculations (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  estimated_cost numeric(14,2),
  material_cost numeric(14,2) not null default 0,
  labor_cost numeric(14,2) not null default 0,
  transport_cost numeric(14,2) not null default 0,
  other_cost numeric(14,2) not null default 0,
  actual_cost numeric(14,2) not null default 0,
  revenue numeric(14,2),
  profit numeric(14,2),
  status text not null default 'DRAFT' check (status in ('DRAFT','APPROVED')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.job_acts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','NOT_REQUIRED')),
  act_date date,
  act_number text,
  description text,
  updated_at timestamptz not null default now()
);

create table public.job_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  status text not null default 'NOT_SENT' check (status in ('NOT_SENT','SENT','NOT_REQUIRED')),
  invoice_number text,
  invoice_date date,
  amount numeric(14,2),
  description text,
  updated_at timestamptz not null default now()
);

create table public.job_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  status text not null default 'NOT_REGISTERED' check (status in ('NOT_REGISTERED','REGISTERED','NOT_REQUIRED')),
  receipt_number text,
  receipt_date date,
  amount numeric(14,2),
  description text,
  updated_at timestamptz not null default now()
);

create table public.job_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  payment_date date not null,
  amount numeric(14,2) not null check (amount >= 0),
  transaction_reference text,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.job_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index jobs_org_work_date_idx on public.jobs(organization_id, work_date desc);
create index jobs_org_status_idx on public.jobs(organization_id, job_status);
create index jobs_display_id_idx on public.jobs(display_id);
create index job_tasks_job_idx on public.job_tasks(job_id);
create index job_materials_job_idx on public.job_materials(job_id);
create index job_workers_job_idx on public.job_workers(job_id);
create index job_work_logs_job_idx on public.job_work_logs(job_id);
create index job_cost_items_job_idx on public.job_cost_items(job_id);
create index job_payments_job_idx on public.job_payments(job_id);
create index job_status_history_job_idx on public.job_status_history(job_id, created_at desc);

create or replace function private.job_profile_role()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select lower(coalesce(
    (select role from public.profiles where id = (select auth.uid())),
    ''
  ));
$$;
revoke all on function private.job_profile_role() from public, anon;
grant execute on function private.job_profile_role() to authenticated;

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
      from public.organization_members member
      join public.profiles profile on profile.id = member.user_id
      where member.organization_id = target_org_id
        and member.user_id = (select auth.uid())
        and member.role in ('admin','manager')
        and profile.role in ('owner','admin','manager')
    );
$$;
revoke all on function private.can_manage_jobs(uuid) from public, anon;
grant execute on function private.can_manage_jobs(uuid) to authenticated;

create or replace function public.create_job(
  p_organization_id uuid,
  p_location text,
  p_work_date date,
  p_work_description text,
  p_name text default null,
  p_has_production boolean default false,
  p_has_repair boolean default false,
  p_has_transport boolean default false,
  p_has_installation boolean default false,
  p_has_electrical boolean default false,
  p_revenue numeric default null,
  p_client_id uuid default null,
  p_responsible_employee_id uuid default null,
  p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_year integer := extract(year from coalesce(p_work_date, current_date));
  v_number integer;
  v_display_id text;
  v_job_id uuid;
begin
  if not (select private.can_manage_jobs(p_organization_id)) then
    raise exception 'JOB_MANAGE_PERMISSION_DENIED';
  end if;

  if btrim(p_location) = '' or btrim(p_work_description) = '' or p_work_date is null then
    raise exception 'JOB_REQUIRED_FIELDS';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || v_year::text, 0));

  insert into public.job_sequences (organization_id, year, last_number)
  values (p_organization_id, v_year, 0)
  on conflict (organization_id) do update
    set last_number = case
      when public.job_sequences.year = v_year then public.job_sequences.last_number + 1
      else 1
    end,
    year = v_year
  returning last_number into v_number;

  v_display_id := 'JOB-' || v_year::text || '-' || lpad(v_number::text, 4, '0');

  insert into public.jobs (
    organization_id, display_id, location, work_date, work_description, name,
    has_production, has_repair, has_transport, has_installation, has_electrical,
    revenue, client_id, responsible_employee_id, description, created_by
  ) values (
    p_organization_id, v_display_id, btrim(p_location), p_work_date, btrim(p_work_description),
    nullif(btrim(coalesce(p_name,'')), ''), p_has_production, p_has_repair, p_has_transport,
    p_has_installation, p_has_electrical, p_revenue, p_client_id, p_responsible_employee_id,
    nullif(btrim(coalesce(p_description,'')), ''), (select auth.uid())
  )
  returning id into v_job_id;

  if p_has_production then
    insert into public.job_tasks (organization_id, job_id, task_type) values (p_organization_id, v_job_id, 'PRODUCTION');
  end if;
  if p_has_repair then
    insert into public.job_tasks (organization_id, job_id, task_type) values (p_organization_id, v_job_id, 'REPAIR');
  end if;
  if p_has_transport then
    insert into public.job_tasks (organization_id, job_id, task_type) values (p_organization_id, v_job_id, 'TRANSPORT');
  end if;
  if p_has_installation then
    insert into public.job_tasks (organization_id, job_id, task_type) values (p_organization_id, v_job_id, 'INSTALLATION');
  end if;
  if p_has_electrical then
    insert into public.job_tasks (organization_id, job_id, task_type) values (p_organization_id, v_job_id, 'ELECTRICAL');
  end if;

  insert into public.job_status_history (organization_id, job_id, to_status, changed_by)
  values (p_organization_id, v_job_id, 'REGISTERED', (select auth.uid()));

  insert into public.job_calculations (job_id, organization_id, estimated_cost, revenue)
  values (v_job_id, p_organization_id, null, p_revenue);

  return v_job_id;
end;
$$;
revoke all on function public.create_job(uuid,text,date,text,text,boolean,boolean,boolean,boolean,boolean,numeric,uuid,uuid,text) from public, anon;
grant execute on function public.create_job(uuid,text,date,text,text,boolean,boolean,boolean,boolean,boolean,numeric,uuid,uuid,text) to authenticated;

create or replace function private.refresh_job_execution(p_job_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_selected_count integer;
  v_not_started integer;
  v_in_progress integer;
  v_completed integer;
  v_manual boolean;
begin
  select count(*), count(*) filter (where status = 'NOT_STARTED'),
         count(*) filter (where status = 'IN_PROGRESS'),
         count(*) filter (where status = 'COMPLETED')
  into v_selected_count, v_not_started, v_in_progress, v_completed
  from public.job_tasks where job_id = p_job_id;

  select manual_completed into v_manual from public.jobs where id = p_job_id;

  if v_selected_count = 0 then
    update public.jobs
    set execution_status = case when v_manual then 'COMPLETED' else 'NOT_STARTED' end,
        progress_percent = case when v_manual then 100 else 0 end
    where id = p_job_id;
  elsif v_in_progress > 0 then
    update public.jobs set execution_status = 'IN_PROGRESS',
      progress_percent = ((v_completed::numeric + v_in_progress::numeric * 0.5) / v_selected_count::numeric * 100)
    where id = p_job_id;
  elsif v_completed = v_selected_count then
    update public.jobs set execution_status = 'COMPLETED', progress_percent = 100 where id = p_job_id;
  else
    update public.jobs set execution_status = 'NOT_STARTED', progress_percent = 0
    where id = p_job_id;
  end if;
end;
$$;

create or replace function private.job_tasks_refresh()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.refresh_job_execution(coalesce(new.job_id, old.job_id));
  return coalesce(new, old);
end;
$$;

create trigger job_tasks_refresh_execution
after insert or update or delete on public.job_tasks
for each row execute function private.job_tasks_refresh();

create or replace function private.calculate_worker_pay()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.total_pay :=
    case new.calculation_type
      when 'HOURLY' then coalesce(new.worked_hours,0) * coalesce(new.hourly_rate,0)
      when 'DAILY' then coalesce(new.daily_rate,0)
      when 'FIXED' then coalesce(new.fixed_amount,0)
    end;
  return new;
end;
$$;

create trigger job_workers_calculate_pay
before insert or update on public.job_workers
for each row execute function private.calculate_worker_pay();

create or replace function public.job_financial_summary(p_job_id uuid)
returns table (
  material_cost numeric,
  labor_cost numeric,
  transport_cost numeric,
  other_cost numeric,
  actual_cost numeric,
  revenue numeric,
  profit numeric,
  total_paid numeric,
  remaining_balance numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with costs as (
    select
      coalesce((select sum(material.total_cost) from public.job_materials material where material.job_id = p_job_id),0) as material,
      coalesce((select sum(worker.total_pay) from public.job_workers worker where worker.job_id = p_job_id),0) as labor,
      coalesce((select sum(cost.amount) from public.job_cost_items cost where cost.job_id = p_job_id and cost.category = 'TRANSPORT'),0) as transport,
      coalesce((select sum(cost.amount) from public.job_cost_items cost where cost.job_id = p_job_id and cost.category = 'OTHER'),0) as other,
      coalesce((select sum(payment.amount) from public.job_payments payment where payment.job_id = p_job_id),0) as paid
  ), base as (
    select
      costs.*,
      (costs.material + costs.labor + costs.transport + costs.other) as actual,
      jobs.revenue
    from costs
    cross join public.jobs jobs
    where jobs.id = p_job_id
  )
  select
    base.material,
    base.labor,
    base.transport,
    base.other,
    base.actual,
    base.revenue,
    case when base.revenue is null then null else base.revenue - base.actual end,
    base.paid,
    case when base.revenue is null then null else base.revenue - base.paid end
  from base;
$$;
revoke all on function public.job_financial_summary(uuid) from public, anon;
grant execute on function public.job_financial_summary(uuid) to authenticated;

create unique index job_cost_material_source_idx
  on public.job_cost_items(job_id, source_type, source_id)
  where source_id is not null;

create or replace function private.sync_material_cost()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_org_id uuid;
begin
  v_job_id := coalesce(new.job_id, old.job_id);
  select organization_id into v_org_id from public.jobs where id = v_job_id;
  if tg_op = 'DELETE' then
    delete from public.job_cost_items
    where source_type = 'MATERIAL' and source_id = old.id;
    return old;
  end if;
  insert into public.job_cost_items (
    organization_id, job_id, category, is_estimated, amount, description, source_type, source_id
  ) values (
    v_org_id, v_job_id, 'MATERIAL', false, new.total_cost,
    'Материалын зардал: ' || new.name, 'MATERIAL', new.id
  )
  on conflict (job_id, source_type, source_id) where source_id is not null
  do update set amount = excluded.amount, description = excluded.description;
  return new;
end;
$$;

create trigger job_materials_sync_cost
after insert or update or delete on public.job_materials
for each row execute function private.sync_material_cost();

create or replace function private.sync_labor_cost()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_org_id uuid;
begin
  v_job_id := coalesce(new.job_id, old.job_id);
  select organization_id into v_org_id from public.jobs where id = v_job_id;
  if tg_op = 'DELETE' then
    delete from public.job_cost_items
    where source_type = 'LABOR' and source_id = old.id;
    return old;
  end if;
  insert into public.job_cost_items (
    organization_id, job_id, category, is_estimated, amount, description, source_type, source_id
  ) values (
    v_org_id, v_job_id, 'LABOR', false, coalesce(new.total_pay,0),
    'Ажилтны цалин: ' || new.employee_name, 'LABOR', new.id
  )
  on conflict (job_id, source_type, source_id) where source_id is not null
  do update set amount = excluded.amount, description = excluded.description;
  return new;
end;
$$;

create trigger job_workers_sync_cost
after insert or update or delete on public.job_workers
for each row execute function private.sync_labor_cost();

create or replace function private.refresh_payment_status()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_revenue numeric;
  v_paid numeric;
begin
  v_job_id := coalesce(new.job_id, old.job_id);
  select revenue into v_revenue from public.jobs where id = v_job_id;
  select coalesce(sum(amount),0) into v_paid
  from public.job_payments where job_id = v_job_id;

  update public.jobs
  set payment_status =
    case
      when v_revenue is null then 'UNPAID'
      when v_paid <= 0 then 'UNPAID'
      when v_paid < v_revenue then 'PARTIALLY_PAID'
      else 'PAID'
    end
  where id = v_job_id;

  return coalesce(new, old);
end;
$$;

create trigger job_payments_refresh_status
after insert or update or delete on public.job_payments
for each row execute function private.refresh_payment_status();

create or replace function private.record_job_status_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.job_status is distinct from new.job_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id, old.job_status, new.job_status, (select auth.uid())
    );
  end if;
  return new;
end;
$$;

create trigger jobs_status_history
after update of job_status on public.jobs
for each row execute function private.record_job_status_history();

create or replace function public.close_job(p_job_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_job public.jobs;
begin
  select * into v_job from public.jobs where id = p_job_id;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  v_org_id := v_job.organization_id;
  if not (select private.can_manage_jobs(v_org_id)) then raise exception 'JOB_MANAGE_PERMISSION_DENIED'; end if;

  if v_job.execution_status <> 'COMPLETED'
    or v_job.final_calculation_status <> 'APPROVED'
    or v_job.act_status not in ('APPROVED','NOT_REQUIRED')
    or v_job.invoice_status not in ('SENT','NOT_REQUIRED')
    or v_job.receipt_status not in ('REGISTERED','NOT_REQUIRED')
    or v_job.payment_status <> 'PAID'
  then
    raise exception 'JOB_CLOSE_REQUIREMENTS_NOT_MET';
  end if;

  update public.jobs
  set job_status = 'CLOSED', closed_at = now()
  where id = p_job_id;
end;
$$;
revoke all on function public.close_job(uuid) from public, anon;
grant execute on function public.close_job(uuid) to authenticated;

create or replace function public.reopen_job(p_job_id uuid, p_reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role text;
begin
  select organization_id into v_org_id from public.jobs where id = p_job_id;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if btrim(coalesce(p_reason,'')) = '' then raise exception 'REOPEN_REASON_REQUIRED'; end if;
  v_role := (select private.job_profile_role());
  if v_role not in ('owner','admin') and not (select private.is_system_admin()) then
    raise exception 'JOB_REOPEN_PERMISSION_DENIED';
  end if;

  update public.jobs
  set job_status = 'IN_PROGRESS',
      closed_at = null,
      reopen_reason = btrim(p_reason)
  where id = p_job_id;
end;
$$;
revoke all on function public.reopen_job(uuid,text) from public, anon;
grant execute on function public.reopen_job(uuid,text) to authenticated;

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
      from public.jobs job
      join public.organization_members member
        on member.organization_id = job.organization_id
       and member.user_id = (select auth.uid())
      join public.profiles profile on profile.id = member.user_id
      where job.id = p_job_id
        and profile.role in ('owner','admin','manager','accountant')
    )
    or exists (
      select 1
      from public.job_workers worker
      join public.employees employee on employee.id = worker.employee_id
      where worker.job_id = p_job_id
        and employee.user_id = (select auth.uid())
    );
$$;
revoke all on function private.can_view_job(uuid) from public, anon;
grant execute on function private.can_view_job(uuid) to authenticated;

alter table public.job_sequences enable row level security;
alter table public.jobs enable row level security;
alter table public.job_tasks enable row level security;
alter table public.job_materials enable row level security;
alter table public.job_workers enable row level security;
alter table public.job_work_logs enable row level security;
alter table public.job_cost_items enable row level security;
alter table public.job_calculations enable row level security;
alter table public.job_acts enable row level security;
alter table public.job_invoices enable row level security;
alter table public.job_receipts enable row level security;
alter table public.job_payments enable row level security;
alter table public.job_status_history enable row level security;

revoke all on table
  public.job_sequences, public.jobs, public.job_tasks, public.job_materials,
  public.job_workers, public.job_work_logs, public.job_cost_items,
  public.job_calculations, public.job_acts, public.job_invoices,
  public.job_receipts, public.job_payments, public.job_status_history
from anon;

grant select, insert, update, delete on table
  public.job_sequences, public.jobs, public.job_tasks, public.job_materials,
  public.job_workers, public.job_work_logs, public.job_cost_items,
  public.job_calculations, public.job_acts, public.job_invoices,
  public.job_receipts, public.job_payments, public.job_status_history
to authenticated;

create policy jobs_select on public.jobs
for select to authenticated
using ((select private.can_view_job(id)));

create policy jobs_insert on public.jobs
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));

create policy jobs_update on public.jobs
for update to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_tasks_select on public.job_tasks
for select to authenticated
using ((select private.can_view_job(job_id)));

create policy job_tasks_insert on public.job_tasks
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));

create policy job_tasks_update on public.job_tasks
for update to authenticated
using (
  (select private.can_manage_jobs(organization_id))
  or (select private.can_view_job(job_id))
)
with check (
  (select private.can_manage_jobs(organization_id))
  or (select private.can_view_job(job_id))
);

create policy job_tasks_delete on public.job_tasks
for delete to authenticated
using ((select private.can_manage_jobs(organization_id)));

create policy job_financial_select on public.job_calculations
for select to authenticated
using ((select private.can_manage_jobs(organization_id)));
create policy job_financial_insert on public.job_calculations
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));
create policy job_financial_update on public.job_calculations
for update to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_materials_manage on public.job_materials
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_workers_manage on public.job_workers
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_work_logs_manage on public.job_work_logs
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_cost_items_manage on public.job_cost_items
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_documents_manage on public.job_acts
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_invoices_manage on public.job_invoices
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_receipts_manage on public.job_receipts
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_payments_manage on public.job_payments
for all to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));

create policy job_status_history_select on public.job_status_history
for select to authenticated
using ((select private.can_view_job(job_id)));

create policy job_status_history_insert on public.job_status_history
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));

grant select on table public.job_sequences to authenticated;
grant select on table
  public.jobs, public.job_tasks, public.job_status_history
to authenticated;