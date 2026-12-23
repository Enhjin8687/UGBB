create or replace function private.record_job_revenue_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.revenue is not distinct from new.revenue then
    return new;
  end if;

  insert into public.job_status_history (
    organization_id, job_id, from_status, to_status, changed_by
  ) values (
    new.organization_id,
    new.id,
    'TOTAL_PRICE: ' || coalesce(old.revenue::text, 'Бүртгээгүй'),
    'TOTAL_PRICE: ' || coalesce(new.revenue::text, 'Бүртгээгүй'),
    (select auth.uid())
  );
  return new;
end;
$$;

revoke all on function private.record_job_revenue_history() from public, anon, authenticated;

create trigger jobs_revenue_record_history
after update of revenue on public.jobs
for each row execute function private.record_job_revenue_history();