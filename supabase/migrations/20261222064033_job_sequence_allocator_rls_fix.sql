create or replace function private.allocate_job_display_id(
  p_organization_id uuid,
  p_year integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number integer;
begin
  if (select auth.uid()) is null
    or not (select private.can_manage_jobs(p_organization_id)) then
    raise exception 'JOB_MANAGE_PERMISSION_DENIED';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_organization_id::text || ':' || p_year::text, 0)
  );

  insert into public.job_sequences (organization_id, year, last_number)
  values (p_organization_id, p_year, 1)
  on conflict (organization_id) do update
    set last_number = case
      when public.job_sequences.year = p_year then public.job_sequences.last_number + 1
      else 1
    end,
    year = p_year
  returning last_number into v_number;

  return 'JOB-' || p_year::text || '-' || pg_catalog.lpad(v_number::text, 4, '0');
end;
$$;

revoke all on function private.allocate_job_display_id(uuid, integer) from public, anon;
grant execute on function private.allocate_job_display_id(uuid, integer) to authenticated;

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
  v_display_id text;
  v_job_id uuid;
begin
  if not (select private.can_manage_jobs(p_organization_id)) then
    raise exception 'JOB_MANAGE_PERMISSION_DENIED';
  end if;

  if btrim(p_location) = '' or btrim(p_work_description) = '' or p_work_date is null then
    raise exception 'JOB_REQUIRED_FIELDS';
  end if;

  v_display_id := private.allocate_job_display_id(p_organization_id, v_year);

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
    insert into public.job_tasks (organization_id, job_id, task_type)
    values (p_organization_id, v_job_id, 'PRODUCTION');
  end if;
  if p_has_repair then
    insert into public.job_tasks (organization_id, job_id, task_type)
    values (p_organization_id, v_job_id, 'REPAIR');
  end if;
  if p_has_transport then
    insert into public.job_tasks (organization_id, job_id, task_type)
    values (p_organization_id, v_job_id, 'TRANSPORT');
  end if;
  if p_has_installation then
    insert into public.job_tasks (organization_id, job_id, task_type)
    values (p_organization_id, v_job_id, 'INSTALLATION');
  end if;
  if p_has_electrical then
    insert into public.job_tasks (organization_id, job_id, task_type)
    values (p_organization_id, v_job_id, 'ELECTRICAL');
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