alter table public.jobs
  add column closed_by uuid references auth.users(id) on delete set null,
  add column close_reason text,
  add column reopened_at timestamptz,
  add column reopened_by uuid references auth.users(id) on delete set null;

alter table public.job_tasks
  add column status_date date;

alter table public.job_tasks
  drop constraint if exists job_tasks_transport_status_check;

alter table public.job_tasks
  add constraint job_tasks_transport_status_check
  check (transport_status is null or transport_status in (
    'PENDING', 'DELIVERED', 'RETURN_REQUIRED', 'RETURNED', 'RETURN_NOT_REQUIRED'
  ));

alter table public.job_workers
  add column salary_paid boolean not null default false,
  add column salary_paid_at timestamptz,
  add column salary_paid_by uuid references auth.users(id) on delete set null;

create table public.job_funding_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  requested_date date not null,
  requested_amount numeric(14,2) not null check (requested_amount > 0),
  purpose text not null check (length(btrim(purpose)) > 0),
  notes text,
  requested_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'PENDING'
    check (status in ('PENDING','APPROVED','REJECTED','PARTIALLY_TRANSFERRED','TRANSFERRED')),
  approved_amount numeric(14,2) check (approved_amount is null or approved_amount > 0),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  settlement_status text not null default 'NOT_STARTED'
    check (settlement_status in ('NOT_STARTED','UNSETTLED','SETTLED')),
  settled_by uuid references auth.users(id) on delete set null,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.job_funding_transfers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  funding_request_id uuid not null references public.job_funding_requests(id) on delete restrict,
  transfer_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  received_by_employee_id uuid references public.employees(id) on delete set null,
  received_by_name text not null check (length(btrim(received_by_name)) > 0),
  notes text,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.funding_expense_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  funding_transfer_id uuid not null references public.job_funding_transfers(id) on delete restrict,
  expense_id uuid not null references public.job_cost_items(id) on delete restrict,
  allocated_amount numeric(14,2) not null check (allocated_amount > 0),
  notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.funding_returns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  funding_transfer_id uuid not null references public.job_funding_transfers(id) on delete restrict,
  returned_at date not null,
  amount numeric(14,2) not null check (amount > 0),
  returned_by_employee_id uuid references public.employees(id) on delete set null,
  returned_by_name text not null check (length(btrim(returned_by_name)) > 0),
  received_by_employee_id uuid references public.employees(id) on delete set null,
  received_by_name text not null check (length(btrim(received_by_name)) > 0),
  notes text,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.job_audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text,
  action text not null,
  previous_value jsonb,
  new_value jsonb,
  notes text,
  occurred_at timestamptz not null default now()
);

create index job_funding_requests_job_idx
  on public.job_funding_requests(job_id, created_at desc);
create index job_funding_transfers_job_idx
  on public.job_funding_transfers(job_id, transfer_date desc);
create index funding_expense_allocations_transfer_idx
  on public.funding_expense_allocations(funding_transfer_id);
create index funding_expense_allocations_expense_idx
  on public.funding_expense_allocations(expense_id);
create index funding_returns_transfer_idx
  on public.funding_returns(funding_transfer_id);
create index job_audit_events_job_idx
  on public.job_audit_events(job_id, occurred_at desc);

create or replace function private.can_manage_finance(target_org_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select private.is_system_admin())
    or (select private.has_org_role(
      target_org_id,
      array['owner','admin','accountant']::text[]
    ));
$$;
revoke all on function private.can_manage_finance(uuid) from public, anon;
grant execute on function private.can_manage_finance(uuid) to authenticated;

create or replace function private.can_manage_funding(target_org_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select private.can_manage_jobs(target_org_id))
    or (select private.can_manage_finance(target_org_id));
$$;
revoke all on function private.can_manage_funding(uuid) from public, anon;
grant execute on function private.can_manage_funding(uuid) to authenticated;

create or replace function private.can_close_job(target_org_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select private.is_system_admin())
    or (
      (select private.job_profile_role()) in ('owner','admin')
      and (select private.has_org_role(target_org_id, array['owner','admin']::text[]))
    );
$$;
revoke all on function private.can_close_job(uuid) from public, anon;
grant execute on function private.can_close_job(uuid) to authenticated;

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
        and member.role in ('owner','admin','manager')
        and profile.role in ('owner','admin','manager')
    );
$$;
revoke all on function private.can_manage_jobs(uuid) from public, anon;
grant execute on function private.can_manage_jobs(uuid) to authenticated;

create or replace function private.guard_open_job()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_job_status text;
begin
  v_job_id := case when tg_op = 'DELETE' then old.job_id else new.job_id end;
  select job_status into v_job_status
  from public.jobs
  where id = v_job_id
  for update;

  if v_job_status = 'CLOSED' then
    raise exception 'JOB_IS_CLOSED';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_open_job() from public, anon, authenticated;

create trigger job_tasks_open_guard before insert or update or delete on public.job_tasks
for each row execute function private.guard_open_job();
create or replace function private.guard_job_execution_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task_count integer;
  v_in_progress integer;
  v_completed integer;
begin
  select count(*),
         count(*) filter (where status = 'IN_PROGRESS'
           or (task_type = 'TRANSPORT' and transport_status = 'RETURN_REQUIRED')),
         count(*) filter (where status = 'COMPLETED'
           and (task_type <> 'TRANSPORT'
             or transport_status in ('RETURNED','RETURN_NOT_REQUIRED')
             or (transport_status = 'DELIVERED' and not requires_return)))
  into v_task_count, v_in_progress, v_completed
  from public.job_tasks
  where job_id = new.id;

  if v_task_count > 0 and new.manual_completed is distinct from old.manual_completed then
    raise exception 'JOB_MANUAL_EXECUTION_REQUIRES_NO_TASKS';
  end if;

  if v_task_count = 0 then
    new.execution_status := case when new.manual_completed then 'COMPLETED' else 'NOT_STARTED' end;
    new.progress_percent := case when new.manual_completed then 100 else 0 end;
  elsif v_in_progress > 0 then
    new.execution_status := 'IN_PROGRESS';
    new.progress_percent := ((v_completed::numeric + v_in_progress::numeric * 0.5) / v_task_count::numeric * 100);
  elsif v_completed = v_task_count then
    new.execution_status := 'COMPLETED';
    new.progress_percent := 100;
  else
    new.execution_status := 'NOT_STARTED';
    new.progress_percent := 0;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_job_execution_fields() from public, anon, authenticated;
create trigger jobs_execution_fields_guard
before update of execution_status, progress_percent, manual_completed on public.jobs
for each row execute function private.guard_job_execution_fields();
create trigger job_workers_open_guard before insert or update or delete on public.job_workers
for each row execute function private.guard_open_job();
create trigger job_materials_open_guard before insert or update or delete on public.job_materials
for each row execute function private.guard_open_job();
create trigger job_cost_items_open_guard before insert or update or delete on public.job_cost_items
for each row execute function private.guard_open_job();
create trigger job_acts_open_guard before insert or update or delete on public.job_acts
for each row execute function private.guard_open_job();
create trigger job_invoices_open_guard before insert or update or delete on public.job_invoices
for each row execute function private.guard_open_job();
create trigger job_receipts_open_guard before insert or update or delete on public.job_receipts
for each row execute function private.guard_open_job();
create trigger job_payments_open_guard before insert or update or delete on public.job_payments
for each row execute function private.guard_open_job();
create trigger job_funding_requests_open_guard
before insert or update or delete on public.job_funding_requests
for each row execute function private.guard_open_job();
create trigger job_funding_transfers_open_guard
before insert or update or delete on public.job_funding_transfers
for each row execute function private.guard_open_job();
create trigger funding_expense_allocations_open_guard
before insert or update or delete on public.funding_expense_allocations
for each row execute function private.guard_open_job();
create trigger funding_returns_open_guard
before insert or update or delete on public.funding_returns
for each row execute function private.guard_open_job();

create or replace function private.validate_job_funding_request()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_transferred numeric(14,2);
  v_job_organization_id uuid;
begin
  if tg_op = 'INSERT' then
    if not (select private.can_manage_jobs(new.organization_id)) then
      raise exception 'JOB_MANAGE_PERMISSION_DENIED';
    end if;
    select organization_id into v_job_organization_id
    from public.jobs where id = new.job_id;
    if not found or v_job_organization_id <> new.organization_id then
      raise exception 'FUNDING_JOB_MISMATCH';
    end if;
    if new.status <> 'PENDING' or new.approved_amount is not null
      or new.approved_by is not null or new.approved_at is not null
      or new.settlement_status <> 'NOT_STARTED' then
      raise exception 'FUNDING_REQUEST_INVALID_INITIAL_STATE';
    end if;
    new.requested_by := (select auth.uid());
    new.updated_at := now();
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id
    or new.job_id is distinct from old.job_id
    or new.requested_date is distinct from old.requested_date
    or new.requested_amount is distinct from old.requested_amount
    or new.purpose is distinct from old.purpose
    or new.notes is distinct from old.notes
    or new.requested_by is distinct from old.requested_by then
    raise exception 'FUNDING_REQUEST_DETAILS_IMMUTABLE';
  end if;

  if new.status is distinct from old.status then
    if not (select private.can_manage_finance(new.organization_id)) then
      raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
    end if;
    if old.status = 'PENDING' and new.status = 'APPROVED' then
      if new.approved_amount is null or new.approved_amount <= 0
        or new.approved_amount > old.requested_amount then
        raise exception 'FUNDING_APPROVED_AMOUNT_INVALID';
      end if;
      new.approved_by := (select auth.uid());
      new.approved_at := now();
    elsif old.status = 'PENDING' and new.status = 'REJECTED' then
      new.approved_amount := null;
      new.approved_by := (select auth.uid());
      new.approved_at := now();
    elsif old.status in ('APPROVED','PARTIALLY_TRANSFERRED')
      and new.status in ('PARTIALLY_TRANSFERRED','TRANSFERRED') then
      select coalesce(sum(amount),0) into v_transferred
      from public.job_funding_transfers
      where funding_request_id = new.id;
      if v_transferred <= 0
        or new.approved_amount is distinct from old.approved_amount
        or (new.status = 'TRANSFERRED' and v_transferred <> old.approved_amount)
        or (new.status = 'PARTIALLY_TRANSFERRED' and v_transferred >= old.approved_amount) then
        raise exception 'FUNDING_TRANSFER_STATUS_INVALID';
      end if;
    else
      raise exception 'FUNDING_REQUEST_STATUS_TRANSITION_INVALID';
    end if;
  elsif new.approved_amount is distinct from old.approved_amount
    or new.approved_by is distinct from old.approved_by
    or new.approved_at is distinct from old.approved_at then
    raise exception 'FUNDING_APPROVAL_FIELDS_IMMUTABLE';
  end if;

  if new.settlement_status is distinct from old.settlement_status then
    if new.settlement_status = 'SETTLED' then
      if not (select private.can_manage_finance(new.organization_id)) then
        raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
      end if;
      if old.settlement_status = 'SETTLED' then
        raise exception 'FUNDING_ALREADY_SETTLED';
      end if;
      new.settled_by := (select auth.uid());
      new.settled_at := now();
    elsif new.settlement_status = 'UNSETTLED' then
      if old.settlement_status not in ('SETTLED','NOT_STARTED') then
        raise exception 'FUNDING_SETTLEMENT_TRANSITION_INVALID';
      end if;
      new.settled_by := null;
      new.settled_at := null;
    else
      raise exception 'FUNDING_SETTLEMENT_TRANSITION_INVALID';
    end if;
  elsif new.settled_by is distinct from old.settled_by
    or new.settled_at is distinct from old.settled_at then
    raise exception 'FUNDING_SETTLEMENT_FIELDS_IMMUTABLE';
  end if;

  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.validate_job_funding_request() from public, anon, authenticated;
create trigger job_funding_requests_validate
before insert or update on public.job_funding_requests
for each row execute function private.validate_job_funding_request();

create or replace function private.validate_job_funding_transfer()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_job_status text;
  v_employee_organization_id uuid;
  v_request public.job_funding_requests;
  v_transferred numeric(14,2);
begin
  if tg_op <> 'INSERT' then
    raise exception 'FUNDING_TRANSFER_IMMUTABLE';
  end if;
  if not (select private.can_manage_finance(new.organization_id)) then
    raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
  end if;

  select job_id into v_job_id
  from public.job_funding_requests
  where id = new.funding_request_id;
  if not found then raise exception 'FUNDING_REQUEST_NOT_FOUND'; end if;

  select job_status into v_job_status
  from public.jobs where id = v_job_id for update;
  if v_job_status = 'CLOSED' then raise exception 'JOB_IS_CLOSED'; end if;

  select * into v_request
  from public.job_funding_requests
  where id = new.funding_request_id
  for update;
  if v_request.job_id <> new.job_id
    or v_request.organization_id <> new.organization_id then
    raise exception 'FUNDING_JOB_MISMATCH';
  end if;
  if new.received_by_employee_id is not null then
    select organization_id into v_employee_organization_id
    from public.employees where id = new.received_by_employee_id;
    if not found or v_employee_organization_id <> new.organization_id then
      raise exception 'FUNDING_EMPLOYEE_ORGANIZATION_MISMATCH';
    end if;
  end if;
  if v_request.status not in ('APPROVED','PARTIALLY_TRANSFERRED')
    or v_request.approved_amount is null then
    raise exception 'FUNDING_REQUEST_NOT_APPROVED';
  end if;

  select coalesce(sum(amount),0) into v_transferred
  from public.job_funding_transfers
  where funding_request_id = new.funding_request_id;
  if v_transferred + new.amount > v_request.approved_amount then
    raise exception 'FUNDING_TRANSFER_EXCEEDS_APPROVED_AMOUNT';
  end if;
  new.recorded_by := (select auth.uid());
  return new;
end;
$$;
revoke all on function private.validate_job_funding_transfer() from public, anon, authenticated;
create trigger job_funding_transfers_validate
before insert or update or delete on public.job_funding_transfers
for each row execute function private.validate_job_funding_transfer();

create or replace function private.refresh_funding_request_after_transfer()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total numeric(14,2);
  v_approved numeric(14,2);
begin
  select coalesce(sum(amount),0) into v_total
  from public.job_funding_transfers
  where funding_request_id = new.funding_request_id;
  select approved_amount into v_approved
  from public.job_funding_requests
  where id = new.funding_request_id;

  update public.job_funding_requests
  set status = case when v_total = v_approved then 'TRANSFERRED' else 'PARTIALLY_TRANSFERRED' end,
      settlement_status = 'UNSETTLED'
  where id = new.funding_request_id;
  return new;
end;
$$;
revoke all on function private.refresh_funding_request_after_transfer() from public, anon, authenticated;
create trigger job_funding_transfers_refresh_request
after insert on public.job_funding_transfers
for each row execute function private.refresh_funding_request_after_transfer();

create or replace function private.validate_funding_expense_allocation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_org_id uuid;
  v_transfer public.job_funding_transfers;
  v_expense public.job_cost_items;
  v_job_status text;
  v_transfer_allocated numeric(14,2);
  v_transfer_returned numeric(14,2);
  v_expense_allocated numeric(14,2);
  v_exclude_allocation_id uuid;
begin
  if tg_op = 'DELETE' then
    v_org_id := old.organization_id;
  else
    v_org_id := new.organization_id;
  end if;
  if not (select private.can_manage_jobs(v_org_id)) then
    raise exception 'JOB_MANAGE_PERMISSION_DENIED';
  end if;
  if tg_op = 'UPDATE' and old.funding_transfer_id is distinct from new.funding_transfer_id then
    raise exception 'FUNDING_TRANSFER_IMMUTABLE';
  end if;
  if tg_op in ('UPDATE','DELETE') then
    v_exclude_allocation_id := old.id;
  end if;

  select job_id into v_job_id
  from public.job_funding_transfers
  where id = case when tg_op = 'DELETE' then old.funding_transfer_id else new.funding_transfer_id end;
  if not found then raise exception 'FUNDING_TRANSFER_NOT_FOUND'; end if;

  select job_status into v_job_status
  from public.jobs where id = v_job_id for update;
  if v_job_status = 'CLOSED' then raise exception 'JOB_IS_CLOSED'; end if;

  select * into v_transfer
  from public.job_funding_transfers
  where id = case when tg_op = 'DELETE' then old.funding_transfer_id else new.funding_transfer_id end
  for update;

  if tg_op <> 'DELETE' then
    select * into v_expense
    from public.job_cost_items
    where id = new.expense_id
    for update;
    if not found then raise exception 'FUNDING_EXPENSE_NOT_FOUND'; end if;
    if v_expense.job_id <> v_transfer.job_id
      or v_expense.organization_id <> v_transfer.organization_id
      or v_expense.is_estimated
      or v_expense.category not in ('MATERIAL','LABOR','TRANSPORT','OTHER') then
      raise exception 'FUNDING_EXPENSE_NOT_ACTUAL_OR_JOB_MISMATCH';
    end if;
    if new.job_id <> v_transfer.job_id
      or new.organization_id <> v_transfer.organization_id then
      raise exception 'FUNDING_JOB_MISMATCH';
    end if;
  end if;

  select coalesce(sum(allocated_amount),0) into v_transfer_allocated
  from public.funding_expense_allocations
  where funding_transfer_id = v_transfer.id
    and (v_exclude_allocation_id is null or id <> v_exclude_allocation_id);
  select coalesce(sum(amount),0) into v_transfer_returned
  from public.funding_returns where funding_transfer_id = v_transfer.id;

  if tg_op <> 'DELETE' and v_transfer_allocated + v_transfer_returned + new.allocated_amount > v_transfer.amount then
    raise exception 'FUNDING_SETTLEMENT_EXCEEDS_TRANSFER';
  end if;

  if tg_op <> 'DELETE' then
    select coalesce(sum(allocated_amount),0) into v_expense_allocated
    from public.funding_expense_allocations
    where expense_id = new.expense_id
      and (v_exclude_allocation_id is null or id <> v_exclude_allocation_id);
    if v_expense_allocated + new.allocated_amount > v_expense.amount then
      raise exception 'FUNDING_ALLOCATION_EXCEEDS_EXPENSE';
    end if;
    new.created_by := case when tg_op = 'INSERT' then (select auth.uid()) else old.created_by end;
    new.updated_at := now();
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.validate_funding_expense_allocation() from public, anon, authenticated;
create trigger funding_expense_allocations_validate
before insert or update or delete on public.funding_expense_allocations
for each row execute function private.validate_funding_expense_allocation();

create or replace function private.prevent_allocated_expense_reduction()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_allocated numeric(14,2);
begin
  if tg_op = 'UPDATE' then
    select coalesce(sum(allocated_amount),0) into v_allocated
    from public.funding_expense_allocations
    where expense_id = old.id;
    if v_allocated > 0 and (
      new.amount < v_allocated
      or new.is_estimated
      or new.job_id is distinct from old.job_id
      or new.organization_id is distinct from old.organization_id
    ) then
      raise exception 'FUNDING_ALLOCATION_EXCEEDS_EXPENSE';
    end if;
    return new;
  end if;

  select coalesce(sum(allocated_amount),0) into v_allocated
  from public.funding_expense_allocations
  where expense_id = old.id;
  if v_allocated > 0 then
    raise exception 'FUNDING_EXPENSE_HAS_ALLOCATIONS';
  end if;
  return old;
end;
$$;
revoke all on function private.prevent_allocated_expense_reduction() from public, anon, authenticated;
create trigger job_cost_items_allocation_guard
before update or delete on public.job_cost_items
for each row execute function private.prevent_allocated_expense_reduction();

create or replace function private.validate_funding_return()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_transfer public.job_funding_transfers;
  v_job_status text;
  v_allocated numeric(14,2);
  v_returned numeric(14,2);
  v_employee_organization_id uuid;
begin
  if tg_op <> 'INSERT' then raise exception 'FUNDING_RETURN_IMMUTABLE'; end if;
  if not (select private.can_manage_finance(new.organization_id)) then
    raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
  end if;

  select job_status into v_job_status
  from public.jobs where id = new.job_id for update;
  if v_job_status = 'CLOSED' then raise exception 'JOB_IS_CLOSED'; end if;

  select * into v_transfer
  from public.job_funding_transfers
  where id = new.funding_transfer_id
  for update;
  if not found then raise exception 'FUNDING_TRANSFER_NOT_FOUND'; end if;
  if new.job_id <> v_transfer.job_id
    or new.organization_id <> v_transfer.organization_id then
    raise exception 'FUNDING_JOB_MISMATCH';
  end if;
  if new.returned_by_employee_id is not null then
    select organization_id into v_employee_organization_id
    from public.employees where id = new.returned_by_employee_id;
    if not found or v_employee_organization_id <> new.organization_id then
      raise exception 'FUNDING_EMPLOYEE_ORGANIZATION_MISMATCH';
    end if;
  end if;
  if new.received_by_employee_id is not null then
    select organization_id into v_employee_organization_id
    from public.employees where id = new.received_by_employee_id;
    if not found or v_employee_organization_id <> new.organization_id then
      raise exception 'FUNDING_EMPLOYEE_ORGANIZATION_MISMATCH';
    end if;
  end if;

  select coalesce(sum(allocated_amount),0) into v_allocated
  from public.funding_expense_allocations
  where funding_transfer_id = new.funding_transfer_id;
  select coalesce(sum(amount),0) into v_returned
  from public.funding_returns
  where funding_transfer_id = new.funding_transfer_id;
  if v_allocated + v_returned + new.amount > v_transfer.amount then
    raise exception 'FUNDING_SETTLEMENT_EXCEEDS_TRANSFER';
  end if;

  new.recorded_by := (select auth.uid());
  return new;
end;
$$;
revoke all on function private.validate_funding_return() from public, anon, authenticated;
create trigger funding_returns_validate
before insert or update or delete on public.funding_returns
for each row execute function private.validate_funding_return();

create or replace function private.invalidate_funding_settlement()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request_id uuid;
begin
  if tg_op = 'DELETE' then
    select funding_request_id into v_request_id
    from public.job_funding_transfers where id = old.funding_transfer_id;
  else
    select funding_request_id into v_request_id
    from public.job_funding_transfers where id = new.funding_transfer_id;
  end if;

  update public.job_funding_requests
  set settlement_status = 'UNSETTLED'
  where id = v_request_id and settlement_status = 'SETTLED';
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function private.invalidate_funding_settlement() from public, anon, authenticated;
create trigger funding_allocations_invalidate_settlement
after insert or update or delete on public.funding_expense_allocations
for each row execute function private.invalidate_funding_settlement();
create trigger funding_returns_invalidate_settlement
after insert on public.funding_returns
for each row execute function private.invalidate_funding_settlement();

create or replace function public.settle_job_funding_request(p_request_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_request public.job_funding_requests;
  v_transferred numeric(14,2);
  v_accounted numeric(14,2);
begin
  select * into v_request
  from public.job_funding_requests
  where id = p_request_id
  for update;
  if not found then raise exception 'FUNDING_REQUEST_NOT_FOUND'; end if;
  if not (select private.can_manage_finance(v_request.organization_id)) then
    raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
  end if;

  select coalesce(sum(amount),0) into v_transferred
  from public.job_funding_transfers
  where funding_request_id = p_request_id;
  select coalesce(sum(
    coalesce((
      select sum(allocation.allocated_amount)
      from public.funding_expense_allocations allocation
      where allocation.funding_transfer_id = transfer.id
    ),0)
    + coalesce((
      select sum(return_row.amount)
      from public.funding_returns return_row
      where return_row.funding_transfer_id = transfer.id
    ),0)
  ),0)
  into v_accounted
  from public.job_funding_transfers transfer
  where transfer.funding_request_id = p_request_id;

  if v_transferred <= 0 or v_accounted <> v_transferred then
    raise exception 'FUNDING_SETTLEMENT_INCOMPLETE';
  end if;

  update public.job_funding_requests
  set settlement_status = 'SETTLED'
  where id = p_request_id;
end;
$$;
revoke all on function public.settle_job_funding_request(uuid) from public, anon;
grant execute on function public.settle_job_funding_request(uuid) to authenticated;

create or replace function private.validate_job_payment_amount()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_revenue numeric(14,2);
  v_paid numeric(14,2);
  v_exclude_payment_id uuid;
begin
  if tg_op = 'UPDATE' and (
    old.job_id is distinct from new.job_id
    or old.organization_id is distinct from new.organization_id
    or old.created_by is distinct from new.created_by
  ) then
    raise exception 'JOB_PAYMENT_DETAILS_IMMUTABLE';
  end if;
  if tg_op = 'UPDATE' then
    v_exclude_payment_id := old.id;
  end if;

  select organization_id, revenue into v_organization_id, v_revenue
  from public.jobs
  where id = new.job_id
  for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if v_organization_id <> new.organization_id then
    raise exception 'JOB_PAYMENT_JOB_CANNOT_CHANGE';
  end if;
  if v_revenue is null then raise exception 'JOB_REVENUE_REQUIRED'; end if;
  if v_revenue <= 0 then raise exception 'JOB_REVENUE_MUST_BE_POSITIVE'; end if;

  select coalesce(sum(amount),0) into v_paid
  from public.job_payments
  where job_id = new.job_id
    and (v_exclude_payment_id is null or id <> v_exclude_payment_id);
  if new.amount <= 0 or v_paid + new.amount > v_revenue then
    raise exception 'JOB_PAYMENT_EXCEEDS_REVENUE';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.validate_job_payment_amount() from public, anon, authenticated;
drop trigger if exists job_payments_validate_full_contract on public.job_payments;
create trigger job_payments_validate_amount
before insert or update on public.job_payments
for each row execute function private.validate_job_payment_amount();

create or replace function private.refresh_payment_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_org_id uuid;
  v_revenue numeric(14,2);
  v_paid numeric(14,2);
begin
  v_job_id := coalesce(new.job_id, old.job_id);
  select organization_id, revenue into v_org_id, v_revenue
  from public.jobs where id = v_job_id;
  if not found then return coalesce(new, old); end if;
  if not (select private.can_manage_finance(v_org_id))
    and not (select private.can_manage_jobs(v_org_id)) then
    raise exception 'JOB_PAYMENT_PERMISSION_DENIED';
  end if;

  select coalesce(sum(amount),0) into v_paid
  from public.job_payments where job_id = v_job_id;
  update public.jobs
  set payment_status = case
    when v_paid <= 0 then 'UNPAID'
    when v_revenue is null or v_paid < v_revenue then 'PARTIALLY_PAID'
    else 'PAID'
  end
  where id = v_job_id;
  return coalesce(new, old);
end;
$$;
revoke all on function private.refresh_payment_status() from public, anon, authenticated;

drop trigger if exists job_workers_sync_cost on public.job_workers;
create trigger job_workers_sync_cost
after insert or delete or update of employee_name, work_date, worked_hours, hourly_rate, daily_rate, fixed_amount, calculation_type
on public.job_workers
for each row execute function private.sync_labor_cost();

create or replace function private.guard_job_worker_salary()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
begin
  if tg_op = 'DELETE' then
    v_org_id := old.organization_id;
  else
    v_org_id := new.organization_id;
  end if;
  if tg_op = 'UPDATE' then
    if (new.employee_name is distinct from old.employee_name
      or new.employee_id is distinct from old.employee_id
      or new.work_date is distinct from old.work_date
      or new.worked_hours is distinct from old.worked_hours
      or new.hourly_rate is distinct from old.hourly_rate
      or new.daily_rate is distinct from old.daily_rate
      or new.fixed_amount is distinct from old.fixed_amount
      or new.calculation_type is distinct from old.calculation_type)
      and not (select private.can_manage_jobs(v_org_id)) then
      raise exception 'JOB_MANAGE_PERMISSION_DENIED';
    end if;
    if (
      new.salary_paid is distinct from old.salary_paid
      or new.salary_paid_at is distinct from old.salary_paid_at
      or new.salary_paid_by is distinct from old.salary_paid_by
    ) and not (select private.can_manage_finance(v_org_id)) then
      raise exception 'FUNDING_FINANCE_PERMISSION_DENIED';
    end if;
    if new.total_pay is distinct from old.total_pay and old.salary_paid then
      new.salary_paid := false;
      new.salary_paid_at := null;
      new.salary_paid_by := null;
    elsif new.salary_paid then
      new.salary_paid_at := coalesce(new.salary_paid_at, now());
      new.salary_paid_by := coalesce(new.salary_paid_by, (select auth.uid()));
    else
      new.salary_paid_at := null;
      new.salary_paid_by := null;
    end if;
  elsif tg_op = 'INSERT' then
    new.salary_paid := false;
    new.salary_paid_at := null;
    new.salary_paid_by := null;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_job_worker_salary() from public, anon, authenticated;
create trigger job_workers_salary_guard
before insert or update on public.job_workers
for each row execute function private.guard_job_worker_salary();

create or replace function private.guard_closed_job_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_paid numeric(14,2);
  v_unsettled boolean;
begin
  if old.job_status = 'CLOSED' then
    if new.job_status <> 'IN_PROGRESS'
      or new.closed_at is not null
      or length(btrim(coalesce(new.reopen_reason,''))) = 0
      or not (select private.can_close_job(old.organization_id))
      or (to_jsonb(new) - array['job_status','closed_at','reopen_reason','reopened_at','reopened_by','updated_at'])
        is distinct from
        (to_jsonb(old) - array['job_status','closed_at','reopen_reason','reopened_at','reopened_by','updated_at']) then
      raise exception 'JOB_IS_CLOSED';
    end if;
    new.reopened_at := now();
    new.reopened_by := (select auth.uid());
  elsif new.job_status = 'CLOSED' then
    if not (select private.can_close_job(new.organization_id))
      or (to_jsonb(new) - array['job_status','closed_at','closed_by','close_reason','updated_at'])
        is distinct from
        (to_jsonb(old) - array['job_status','closed_at','closed_by','close_reason','updated_at']) then
      raise exception 'JOB_CLOSE_PERMISSION_DENIED';
    end if;
    if new.execution_status <> 'COMPLETED'
      or new.final_calculation_status <> 'APPROVED'
      or new.act_status not in ('APPROVED','NOT_REQUIRED')
      or new.invoice_status not in ('SENT','NOT_REQUIRED')
      or new.receipt_status not in ('REGISTERED','NOT_REQUIRED')
      or new.revenue is null or new.revenue <= 0 then
      raise exception 'JOB_CLOSE_REQUIREMENTS_NOT_MET';
    end if;

    select coalesce(sum(amount),0) into v_paid
    from public.job_payments where job_id = new.id;
    if v_paid < new.revenue then
      raise exception 'JOB_CLOSE_REQUIREMENTS_NOT_MET';
    end if;

    select exists (
      select 1
      from public.job_funding_transfers transfer
      left join (
        select funding_transfer_id, sum(allocated_amount) as amount
        from public.funding_expense_allocations
        group by funding_transfer_id
      ) allocation on allocation.funding_transfer_id = transfer.id
      left join (
        select funding_transfer_id, sum(amount) as amount
        from public.funding_returns
        group by funding_transfer_id
      ) returned on returned.funding_transfer_id = transfer.id
      where transfer.job_id = new.id
        and transfer.amount <> coalesce(allocation.amount,0) + coalesce(returned.amount,0)
    ) into v_unsettled;
    if v_unsettled or exists (
      select 1 from public.job_funding_requests request
      where request.job_id = new.id
        and exists (
          select 1 from public.job_funding_transfers transfer
          where transfer.funding_request_id = request.id
        )
        and request.settlement_status <> 'SETTLED'
    ) then
      raise exception 'JOB_CLOSE_REQUIREMENTS_NOT_MET';
    end if;

    new.closed_at := now();
    new.closed_by := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.guard_closed_job_update() from public, anon, authenticated;
create trigger jobs_closed_guard before update on public.jobs
for each row execute function private.guard_closed_job_update();

create or replace function public.close_job_with_audit(p_job_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_paid numeric(14,2);
  v_unsettled boolean;
  v_blockers text[] := array[]::text[];
begin
  select * into v_job
  from public.jobs
  where id = p_job_id
  for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if not (select private.can_close_job(v_job.organization_id)) then
    raise exception 'JOB_CLOSE_PERMISSION_DENIED';
  end if;
  if v_job.job_status = 'CLOSED' then raise exception 'JOB_ALREADY_CLOSED'; end if;

  if v_job.execution_status <> 'COMPLETED' then
    v_blockers := array_append(v_blockers, 'Гүйцэтгэл дуусаагүй');
  end if;
  if v_job.final_calculation_status <> 'APPROVED' then
    v_blockers := array_append(v_blockers, 'Бодит зардлыг батлаагүй');
  end if;
  if v_job.act_status not in ('APPROVED','NOT_REQUIRED') then
    v_blockers := array_append(v_blockers, 'Акт баталгаажаагүй эсвэл шаардлагагүй гэж тэмдэглээгүй');
  end if;
  if v_job.invoice_status not in ('SENT','NOT_REQUIRED') then
    v_blockers := array_append(v_blockers, 'Нэхэмжлэх илгээгдээгүй эсвэл шаардлагагүй гэж тэмдэглээгүй');
  end if;
  if v_job.receipt_status not in ('REGISTERED','NOT_REQUIRED') then
    v_blockers := array_append(v_blockers, 'Баримт бүртгээгүй эсвэл шаардлагагүй гэж тэмдэглээгүй');
  end if;

  select coalesce(sum(amount),0) into v_paid
  from public.job_payments
  where job_id = p_job_id;
  if v_job.revenue is null or v_job.revenue <= 0 or v_paid < v_job.revenue then
    v_blockers := array_append(v_blockers, 'Захиалагчийн төлбөр бүрэн ороогүй');
  end if;

  select exists (
    select 1
    from public.job_funding_transfers transfer
    left join (
      select funding_transfer_id, sum(allocated_amount) as amount
      from public.funding_expense_allocations
      group by funding_transfer_id
    ) allocation on allocation.funding_transfer_id = transfer.id
    left join (
      select funding_transfer_id, sum(amount) as amount
      from public.funding_returns
      group by funding_transfer_id
    ) returned on returned.funding_transfer_id = transfer.id
    where transfer.job_id = p_job_id
      and transfer.amount <> coalesce(allocation.amount,0) + coalesce(returned.amount,0)
  ) into v_unsettled;
  if v_unsettled or exists (
    select 1 from public.job_funding_requests request
    where request.job_id = p_job_id
      and exists (
        select 1 from public.job_funding_transfers transfer
        where transfer.funding_request_id = request.id
      )
      and request.settlement_status <> 'SETTLED'
  ) then
    v_blockers := array_append(v_blockers, 'Санхүүжилтийн тооцоо дутуу');
  end if;

  if cardinality(v_blockers) > 0 then
    perform private.record_job_close_failure(p_job_id, v_blockers);
    return jsonb_build_object('success', false, 'blockers', to_jsonb(v_blockers));
  end if;

  update public.jobs
  set job_status = 'CLOSED',
      closed_at = now(),
      close_reason = nullif(btrim(coalesce(p_reason,'')), '')
  where id = p_job_id;

  return jsonb_build_object('success', true, 'blockers', '[]'::jsonb);
end;
$$;
revoke all on function public.close_job_with_audit(uuid,text) from public, anon;
grant execute on function public.close_job_with_audit(uuid,text) to authenticated;

create or replace function public.close_job(p_job_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  v_result := public.close_job_with_audit(p_job_id, null);
  if not (v_result ->> 'success')::boolean then
    raise exception 'JOB_CLOSE_REQUIREMENTS_NOT_MET';
  end if;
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
  v_job public.jobs;
begin
  if length(btrim(coalesce(p_reason,''))) = 0 then
    raise exception 'REOPEN_REASON_REQUIRED';
  end if;
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if not (select private.can_close_job(v_job.organization_id)) then
    raise exception 'JOB_REOPEN_PERMISSION_DENIED';
  end if;
  if v_job.job_status <> 'CLOSED' then raise exception 'JOB_NOT_CLOSED'; end if;

  update public.jobs
  set job_status = 'IN_PROGRESS',
      closed_at = null,
      reopen_reason = btrim(p_reason)
  where id = p_job_id;
end;
$$;
revoke all on function public.reopen_job(uuid,text) from public, anon;
grant execute on function public.reopen_job(uuid,text) to authenticated;

create or replace function private.record_job_close_failure(p_job_id uuid, p_blockers text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_actor uuid := (select auth.uid());
  v_actor_name text;
begin
  select * into v_job from public.jobs where id = p_job_id;
  if not found or not (select private.can_close_job(v_job.organization_id)) then
    raise exception 'JOB_CLOSE_PERMISSION_DENIED';
  end if;
  select display_name into v_actor_name from public.profiles where id = v_actor;
  insert into public.job_audit_events (
    organization_id, job_id, actor_id, actor_name, action,
    previous_value, new_value, notes
  ) values (
    v_job.organization_id, v_job.id, v_actor, v_actor_name,
    'Ажил хаах оролдлого амжилтгүй',
    to_jsonb(v_job), null, array_to_string(p_blockers, '; ')
  );
end;
$$;
revoke all on function private.record_job_close_failure(uuid,text[]) from public, anon, authenticated;

create or replace function private.capture_job_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_job_id uuid;
  v_org_id uuid;
  v_action text;
  v_actor uuid := (select auth.uid());
  v_actor_name text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;

  if tg_table_name = 'jobs' then
    v_job_id := coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid);
    v_org_id := coalesce((v_new ->> 'organization_id')::uuid, (v_old ->> 'organization_id')::uuid);
    if tg_op = 'INSERT' then
      v_action := 'Ажил үүсгэсэн';
    elsif v_old ->> 'job_status' is distinct from v_new ->> 'job_status'
      and v_new ->> 'job_status' = 'CLOSED' then
      v_action := 'Ажил хаасан';
    elsif v_old ->> 'job_status' is distinct from v_new ->> 'job_status'
      and v_old ->> 'job_status' = 'CLOSED' then
      v_action := 'Ажил дахин нээсэн';
    else
      v_action := 'Ажлын мэдээлэл өөрчилсөн';
      v_old := v_old - 'updated_at';
      v_new := v_new - 'updated_at';
      if v_old = v_new then return coalesce(new,old); end if;
    end if;
  else
    v_job_id := coalesce((v_new ->> 'job_id')::uuid, (v_old ->> 'job_id')::uuid);
    v_org_id := coalesce((v_new ->> 'organization_id')::uuid, (v_old ->> 'organization_id')::uuid);
    case tg_table_name
      when 'job_tasks' then v_action := 'Гүйцэтгэлийн төлөв өөрчилсөн';
      when 'job_workers' then
        if v_old ->> 'salary_paid' is distinct from v_new ->> 'salary_paid' then
          v_action := 'Цалингийн олголтын төлөв өөрчилсөн';
        elsif v_old ->> 'total_pay' is distinct from v_new ->> 'total_pay' then
          v_action := 'Цалин өөрчилсөн';
        elsif tg_op = 'INSERT' then
          v_action := 'Ажилтан нэмсэн';
        else
          v_action := 'Ажилтны мэдээлэл өөрчилсөн';
        end if;
      when 'job_materials' then v_action := 'Материалын зардал өөрчилсөн';
      when 'job_cost_items' then
        if coalesce(v_new ->> 'source_type', v_old ->> 'source_type') is not null then
          return coalesce(new,old);
        end if;
        v_action := 'Бодит зардал өөрчилсөн';
      when 'job_payments' then v_action := 'Төлбөрийн бүртгэл өөрчилсөн';
      when 'job_acts' then v_action := 'Актын төлөв өөрчилсөн';
      when 'job_invoices' then v_action := 'Нэхэмжлэхийн төлөв өөрчилсөн';
      when 'job_receipts' then v_action := 'Баримтын төлөв өөрчилсөн';
      when 'job_funding_requests' then
        if tg_op = 'INSERT' then v_action := 'Санхүүжилт хүссэн';
        elsif v_old ->> 'status' is distinct from v_new ->> 'status'
          and v_new ->> 'status' in ('APPROVED','REJECTED') then
          v_action := case when v_new ->> 'status' = 'APPROVED'
            then 'Санхүүжилт баталсан' else 'Санхүүжилт татгалзсан' end;
        elsif v_old ->> 'settlement_status' is distinct from v_new ->> 'settlement_status'
          and v_new ->> 'settlement_status' = 'SETTLED' then
          v_action := 'Санхүүжилтийн тооцоо нийлсэн';
        else v_action := 'Санхүүжилтийн хүсэлтийн төлөв өөрчилсөн';
        end if;
      when 'job_funding_transfers' then v_action := 'Мөнгө шилжүүлсэн';
      when 'funding_expense_allocations' then
        v_action := case when tg_op = 'INSERT' then 'Санхүүжилтийн зарцуулалт нэмсэн'
          when tg_op = 'UPDATE' then 'Санхүүжилтийн зарцуулалт зассан'
          else 'Санхүүжилтийн зарцуулалт цуцалсан' end;
      when 'funding_returns' then v_action := 'Мөнгө буцаан тушаасан';
      else v_action := 'Ажлын мэдээлэл өөрчилсөн';
    end case;
  end if;

  select display_name into v_actor_name
  from public.profiles where id = v_actor;

  insert into public.job_audit_events (
    organization_id, job_id, actor_id, actor_name, action,
    previous_value, new_value
  ) values (
    v_org_id, v_job_id, v_actor, v_actor_name, v_action, v_old, v_new
  );
  return coalesce(new,old);
end;
$$;
revoke all on function private.capture_job_audit_event() from public, anon, authenticated;

create trigger jobs_audit_event after insert or update on public.jobs
for each row execute function private.capture_job_audit_event();
create trigger job_tasks_audit_event after insert or update or delete on public.job_tasks
for each row execute function private.capture_job_audit_event();
create trigger job_workers_audit_event after insert or update or delete on public.job_workers
for each row execute function private.capture_job_audit_event();
create trigger job_materials_audit_event after insert or update or delete on public.job_materials
for each row execute function private.capture_job_audit_event();
create trigger job_cost_items_audit_event after insert or update or delete on public.job_cost_items
for each row execute function private.capture_job_audit_event();
create trigger job_payments_audit_event after insert or update or delete on public.job_payments
for each row execute function private.capture_job_audit_event();
create trigger job_acts_audit_event after insert or update or delete on public.job_acts
for each row execute function private.capture_job_audit_event();
create trigger job_invoices_audit_event after insert or update or delete on public.job_invoices
for each row execute function private.capture_job_audit_event();
create trigger job_receipts_audit_event after insert or update or delete on public.job_receipts
for each row execute function private.capture_job_audit_event();
create trigger job_funding_requests_audit_event
after insert or update on public.job_funding_requests
for each row execute function private.capture_job_audit_event();
create trigger job_funding_transfers_audit_event
after insert on public.job_funding_transfers
for each row execute function private.capture_job_audit_event();
create trigger funding_expense_allocations_audit_event
after insert or update or delete on public.funding_expense_allocations
for each row execute function private.capture_job_audit_event();
create trigger funding_returns_audit_event
after insert on public.funding_returns
for each row execute function private.capture_job_audit_event();

create or replace function private.record_job_payment_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_job_id uuid;
  v_event text;
  v_detail text;
begin
  v_org_id := coalesce(new.organization_id, old.organization_id);
  v_job_id := coalesce(new.job_id, old.job_id);
  if not (select private.can_manage_finance(v_org_id))
    and not (select private.can_manage_jobs(v_org_id)) then
    raise exception 'JOB_PAYMENT_PERMISSION_DENIED';
  end if;

  if tg_op = 'INSERT' then
    v_event := 'PAYMENT_ADDED';
    v_detail := 'Дүн: ' || new.amount::text || '₮ · Огноо: ' || new.payment_date::text;
  elsif tg_op = 'UPDATE' then
    v_event := 'PAYMENT_UPDATED';
    v_detail := 'Өмнөх дүн: ' || old.amount::text || '₮ · Шинэ дүн: ' || new.amount::text || '₮';
  else
    v_event := 'PAYMENT_DELETED';
    v_detail := 'Устгасан дүн: ' || old.amount::text || '₮';
  end if;

  insert into public.job_status_history (
    organization_id, job_id, to_status, reason, changed_by
  ) values (
    v_org_id, v_job_id, v_event, v_detail, (select auth.uid())
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.record_job_payment_history() from public, anon, authenticated;

drop policy if exists job_status_history_select on public.job_status_history;
create policy job_status_history_select on public.job_status_history
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
drop policy if exists job_status_history_insert on public.job_status_history;
create policy job_status_history_insert on public.job_status_history
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));

alter table public.job_funding_requests enable row level security;
alter table public.job_funding_transfers enable row level security;
alter table public.funding_expense_allocations enable row level security;
alter table public.funding_returns enable row level security;
alter table public.job_audit_events enable row level security;

revoke all on table public.job_funding_requests, public.job_funding_transfers,
  public.funding_expense_allocations, public.funding_returns, public.job_audit_events
from public, anon, authenticated;
grant select, insert, update on table public.job_funding_requests to authenticated;
grant select, insert on table public.job_funding_transfers to authenticated;
grant select, insert, update, delete on table public.funding_expense_allocations to authenticated;
grant select, insert on table public.funding_returns to authenticated;
grant select on table public.job_audit_events to authenticated;

create policy job_funding_requests_select on public.job_funding_requests
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
create policy job_funding_requests_insert on public.job_funding_requests
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));
create policy job_funding_requests_update on public.job_funding_requests
for update to authenticated
using ((select private.can_manage_funding(organization_id)))
with check ((select private.can_manage_funding(organization_id)));

create policy job_funding_transfers_select on public.job_funding_transfers
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
create policy job_funding_transfers_insert on public.job_funding_transfers
for insert to authenticated
with check ((select private.can_manage_finance(organization_id)));

create policy funding_expense_allocations_select on public.funding_expense_allocations
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
create policy funding_expense_allocations_insert on public.funding_expense_allocations
for insert to authenticated
with check ((select private.can_manage_jobs(organization_id)));
create policy funding_expense_allocations_update on public.funding_expense_allocations
for update to authenticated
using ((select private.can_manage_jobs(organization_id)))
with check ((select private.can_manage_jobs(organization_id)));
create policy funding_expense_allocations_delete on public.funding_expense_allocations
for delete to authenticated
using ((select private.can_manage_jobs(organization_id)));

create policy funding_returns_select on public.funding_returns
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
create policy funding_returns_insert on public.funding_returns
for insert to authenticated
with check ((select private.can_manage_finance(organization_id)));

create policy job_audit_events_select on public.job_audit_events
for select to authenticated
using ((select private.can_manage_funding(organization_id)));

create policy job_materials_finance_select on public.job_materials
for select to authenticated
using ((select private.can_manage_finance(organization_id)));
create policy job_workers_finance_select on public.job_workers
for select to authenticated
using ((select private.can_manage_finance(organization_id)));
create policy job_workers_finance_update on public.job_workers
for update to authenticated
using ((select private.can_manage_finance(organization_id)))
with check ((select private.can_manage_finance(organization_id)));
create policy job_cost_items_finance_select on public.job_cost_items
for select to authenticated
using ((select private.can_manage_finance(organization_id)));
create policy job_calculations_finance_select on public.job_calculations
for select to authenticated
using ((select private.can_manage_finance(organization_id)));
drop policy if exists job_payments_manage on public.job_payments;
create policy job_payments_select on public.job_payments
for select to authenticated
using ((select private.can_manage_funding(organization_id)));
create policy job_payments_finance_manage on public.job_payments
for all to authenticated
using ((select private.can_manage_finance(organization_id)))
with check ((select private.can_manage_finance(organization_id)));

