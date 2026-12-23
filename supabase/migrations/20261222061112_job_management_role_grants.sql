grant select, insert, update, delete on table
  public.job_sequences,
  public.jobs,
  public.job_tasks,
  public.job_materials,
  public.job_workers,
  public.job_work_logs,
  public.job_cost_items,
  public.job_calculations,
  public.job_acts,
  public.job_invoices,
  public.job_receipts,
  public.job_payments,
  public.job_status_history
to service_role;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;