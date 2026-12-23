create unique index if not exists job_acts_job_id_unique_idx on public.job_acts(job_id);
create unique index if not exists job_invoices_job_id_unique_idx on public.job_invoices(job_id);
create unique index if not exists job_receipts_job_id_unique_idx on public.job_receipts(job_id);

create or replace function private.record_job_status_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.job_status is distinct from new.job_status then
    insert into public.job_status_history (
      organization_id, job_id, from_status, to_status, reason, changed_by
    ) values (
      new.organization_id, new.id, old.job_status, new.job_status,
      nullif(btrim(coalesce(new.reopen_reason,'')), ''),
      (select auth.uid())
    );
  end if;
  return new;
end;
$$;