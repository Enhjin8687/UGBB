create or replace function private.validate_job_full_payment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_revenue numeric;
  v_other_payment_exists boolean;
begin
  if tg_op = 'UPDATE' and old.job_id is distinct from new.job_id then
    raise exception 'JOB_PAYMENT_JOB_CANNOT_CHANGE';
  end if;

  select revenue
  into v_revenue
  from public.jobs
  where id = new.job_id
  for update;
  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;
  if v_revenue is null then
    raise exception 'JOB_REVENUE_REQUIRED';
  end if;
  if v_revenue <= 0 then
    raise exception 'JOB_REVENUE_MUST_BE_POSITIVE';
  end if;
  if new.amount is distinct from v_revenue then
    raise exception 'JOB_PAYMENT_MUST_MATCH_REVENUE';
  end if;

  if tg_op = 'INSERT' then
    select exists (
      select 1
      from public.job_payments
      where job_id = new.job_id
    )
    into v_other_payment_exists;
  else
    select exists (
      select 1
      from public.job_payments
      where job_id = new.job_id
        and id <> old.id
    )
    into v_other_payment_exists;
  end if;

  if v_other_payment_exists then
    raise exception 'JOB_PAYMENT_DUPLICATE_NOT_ALLOWED';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_job_full_payment() from public, anon, authenticated;

create trigger job_payments_validate_full_contract
before insert or update on public.job_payments
for each row execute function private.validate_job_full_payment();