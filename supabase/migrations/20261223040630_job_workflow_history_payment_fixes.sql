create or replace function private.refresh_job_execution(p_job_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_selected_count integer;
  v_in_progress integer;
  v_completed integer;
  v_manual boolean;
begin
  select count(*),
         count(*) filter (where status = 'IN_PROGRESS'),
         count(*) filter (where status = 'COMPLETED')
  into v_selected_count, v_in_progress, v_completed
  from public.job_tasks
  where job_id = p_job_id;

  select manual_completed
  into v_manual
  from public.jobs
  where id = p_job_id;

  if v_selected_count = 0 then
    update public.jobs
    set execution_status = case when v_manual then 'COMPLETED' else 'NOT_STARTED' end,
        progress_percent = case when v_manual then 100 else 0 end
    where id = p_job_id;
  elsif v_in_progress > 0 then
    update public.jobs
    set execution_status = 'IN_PROGRESS',
        progress_percent = ((v_completed::numeric + v_in_progress::numeric * 0.5) / v_selected_count::numeric * 100)
    where id = p_job_id;
  elsif v_completed = v_selected_count then
    update public.jobs
    set execution_status = 'COMPLETED',
        progress_percent = 100
    where id = p_job_id;
  else
    update public.jobs
    set execution_status = 'NOT_STARTED',
        progress_percent = 0
    where id = p_job_id;
  end if;
end;
$$;

revoke all on function private.refresh_job_execution(uuid) from public, anon, authenticated;

-- Trigger-only updates keep authorized task changes and their derived audit state consistent.
create or replace function private.job_tasks_refresh()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_org_id uuid;
begin
  v_job_id := coalesce(new.job_id, old.job_id);
  if not (select private.can_view_job(v_job_id)) then
    raise exception 'JOB_VIEW_PERMISSION_DENIED';
  end if;

  if tg_op = 'UPDATE' and old.job_id is distinct from new.job_id then
    if not (select private.can_view_job(old.job_id)) then
      raise exception 'JOB_VIEW_PERMISSION_DENIED';
    end if;
    perform private.refresh_job_execution(old.job_id);
  end if;

  if tg_op = 'UPDATE' and old.status is distinct from new.status then
    select organization_id
    into v_org_id
    from public.jobs
    where id = new.job_id;
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      v_org_id, new.job_id,
      'TASK_STATUS: ' || old.task_type || ': ' || old.status,
      'TASK_STATUS: ' || new.task_type || ': ' || new.status,
      (select auth.uid())
    );
  end if;

  perform private.refresh_job_execution(v_job_id);
  return coalesce(new, old);
end;
$$;

revoke all on function private.job_tasks_refresh() from public, anon, authenticated;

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
  if tg_op = 'UPDATE' and old.job_id is distinct from new.job_id then
    select revenue into v_revenue from public.jobs where id = old.job_id;
    select coalesce(sum(amount), 0) into v_paid
    from public.job_payments where job_id = old.job_id;
    update public.jobs
    set payment_status = case
      when v_paid <= 0 then 'UNPAID'
      when v_revenue is null or v_paid < v_revenue then 'PARTIALLY_PAID'
      else 'PAID'
    end
    where id = old.job_id;
  end if;

  v_job_id := coalesce(new.job_id, old.job_id);
  select revenue into v_revenue from public.jobs where id = v_job_id;
  select coalesce(sum(amount), 0) into v_paid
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

create or replace function private.jobs_revenue_refresh_payment_status()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_paid numeric;
begin
  if old.revenue is distinct from new.revenue then
    select coalesce(sum(amount), 0) into v_paid
    from public.job_payments
    where job_id = new.id;
    update public.jobs
    set payment_status = case
      when v_paid <= 0 then 'UNPAID'
      when v_paid < new.revenue or new.revenue is null then 'PARTIALLY_PAID'
      else 'PAID'
    end
    where id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.jobs_revenue_refresh_payment_status() from public, anon, authenticated;

drop trigger if exists jobs_revenue_refresh_payment_status on public.jobs;
create trigger jobs_revenue_refresh_payment_status
after update of revenue on public.jobs
for each row execute function private.jobs_revenue_refresh_payment_status();

update public.jobs as job
set payment_status = case
  when totals.paid <= 0 then 'UNPAID'
  when job.revenue is null or totals.paid < job.revenue then 'PARTIALLY_PAID'
  else 'PAID'
end
from (
  select current_job.id, coalesce(sum(payment.amount), 0) as paid
  from public.jobs as current_job
  left join public.job_payments as payment on payment.job_id = current_job.id
  group by current_job.id
) as totals
where totals.id = job.id;

create or replace function private.record_job_payment_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_job_id uuid;
  v_event text;
  v_detail text;
begin
  if tg_op = 'INSERT' then
    v_org_id := new.organization_id;
    v_job_id := new.job_id;
    v_event := 'PAYMENT_ADDED';
    v_detail := 'Дүн: ' || new.amount::text || '₮ · Огноо: ' || new.payment_date::text;
  elsif tg_op = 'UPDATE' then
    v_org_id := new.organization_id;
    v_job_id := new.job_id;
    v_event := 'PAYMENT_UPDATED';
    v_detail := 'Өмнөх дүн: ' || old.amount::text || '₮ · Шинэ дүн: ' || new.amount::text || '₮';
  else
    v_org_id := old.organization_id;
    v_job_id := old.job_id;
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

drop trigger if exists job_payments_record_history on public.job_payments;
create trigger job_payments_record_history
after insert or update or delete on public.job_payments
for each row execute function private.record_job_payment_history();

create or replace function private.record_job_status_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reason text;
begin
  if old.job_status is distinct from new.job_status then
    if old.job_status = 'CLOSED' and new.job_status <> 'CLOSED' then
      v_reason := nullif(btrim(coalesce(new.reopen_reason, '')), '');
    end if;
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, reason, changed_by
    ) values (
      new.organization_id, new.id,
      'JOB_STATUS: ' || old.job_status, 'JOB_STATUS: ' || new.job_status,
      v_reason, (select auth.uid())
    );
  end if;

  if old.execution_status is distinct from new.execution_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'EXECUTION_STATUS: ' || old.execution_status, 'EXECUTION_STATUS: ' || new.execution_status,
      (select auth.uid())
    );
  end if;

  if old.final_calculation_status is distinct from new.final_calculation_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'FINAL_CALCULATION_STATUS: ' || old.final_calculation_status, 'FINAL_CALCULATION_STATUS: ' || new.final_calculation_status,
      (select auth.uid())
    );
  end if;

  if old.act_status is distinct from new.act_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'ACT_STATUS: ' || old.act_status, 'ACT_STATUS: ' || new.act_status,
      (select auth.uid())
    );
  end if;

  if old.invoice_status is distinct from new.invoice_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'INVOICE_STATUS: ' || old.invoice_status, 'INVOICE_STATUS: ' || new.invoice_status,
      (select auth.uid())
    );
  end if;

  if old.receipt_status is distinct from new.receipt_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'RECEIPT_STATUS: ' || old.receipt_status, 'RECEIPT_STATUS: ' || new.receipt_status,
      (select auth.uid())
    );
  end if;

  if old.payment_status is distinct from new.payment_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, changed_by
    ) values (
      new.organization_id, new.id,
      'PAYMENT_STATUS: ' || old.payment_status, 'PAYMENT_STATUS: ' || new.payment_status,
      (select auth.uid())
    );
  end if;

  return new;
end;
$$;

revoke all on function private.record_job_status_history() from public, anon, authenticated;

drop trigger if exists jobs_status_history on public.jobs;
create trigger jobs_status_history
after update of job_status, execution_status, final_calculation_status, act_status, invoice_status, receipt_status, payment_status
on public.jobs
for each row execute function private.record_job_status_history();

create or replace function public.approve_job_calculation(p_job_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_actual_cost numeric;
  v_profit numeric;
begin
  select *
  into v_job
  from public.jobs
  where id = p_job_id
  for update;
  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;
  if not (select private.can_manage_jobs(v_job.organization_id)) then
    raise exception 'JOB_MANAGE_PERMISSION_DENIED';
  end if;

  select summary.actual_cost, summary.profit
  into v_actual_cost, v_profit
  from public.job_financial_summary(p_job_id) as summary;

  update public.job_calculations
  set revenue = v_job.revenue,
      actual_cost = coalesce(v_actual_cost, 0),
      profit = v_profit,
      status = 'APPROVED',
      approved_by = (select auth.uid()),
      approved_at = now()
  where job_id = p_job_id
    and organization_id = v_job.organization_id;
  if not found then
    raise exception 'JOB_CALCULATION_NOT_FOUND';
  end if;

  update public.jobs
  set final_calculation_status = 'APPROVED'
  where id = p_job_id;
end;
$$;

revoke all on function public.approve_job_calculation(uuid) from public, anon;
grant execute on function public.approve_job_calculation(uuid) to authenticated;