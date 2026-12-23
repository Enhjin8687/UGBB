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
    or (
      v_job.revenue is not null
      and v_job.payment_status not in ('PAID','PARTIALLY_PAID')
    )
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