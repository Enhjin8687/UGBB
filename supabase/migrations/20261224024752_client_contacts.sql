alter table public.clients
  add column notes text,
  add constraint clients_name_nonblank check (length(btrim(name)) > 0) not valid,
  add constraint clients_id_organization_key unique (id, organization_id);

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_contacts_client_organization_fk
    foreign key (client_id, organization_id)
    references public.clients(id, organization_id)
    on delete cascade,
  constraint client_contacts_client_org_id_key
    unique (client_id, organization_id, id)
);

create index client_contacts_organization_client_idx
  on public.client_contacts (organization_id, client_id);

create trigger client_contacts_updated_at
before update on public.client_contacts
for each row execute function public.set_updated_at();

alter table public.client_contacts enable row level security;

revoke all on table public.client_contacts from public, anon;
grant select, insert, update, delete on table public.client_contacts to authenticated;

create policy client_contacts_select on public.client_contacts
for select to authenticated
using (
  (select private.is_system_admin())
  or (select private.is_org_member(organization_id))
);

create policy client_contacts_insert on public.client_contacts
for insert to authenticated
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

create policy client_contacts_update on public.client_contacts
for update to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
)
with check (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

create policy client_contacts_delete on public.client_contacts
for delete to authenticated
using (
  (select private.is_system_admin())
  or (select private.has_org_role(organization_id, array['manager']::text[]))
);

insert into public.client_contacts (
  organization_id,
  client_id,
  name,
  phone,
  email
)
select
  client.organization_id,
  client.id,
  coalesce(nullif(btrim(client.contact_name), ''), 'Нэр тодорхойгүй'),
  nullif(btrim(client.phone), ''),
  nullif(btrim(client.email), '')
from public.clients as client
where nullif(btrim(client.contact_name), '') is not null
   or nullif(btrim(client.phone), '') is not null
   or nullif(btrim(client.email), '') is not null;

alter table public.jobs
  add column client_contact_id uuid,
  add constraint jobs_contact_requires_client
    check (client_contact_id is null or client_id is not null);

update public.jobs as job
set client_contact_id = contact.id
from public.client_contacts as contact
where job.client_id = contact.client_id
  and job.organization_id = contact.organization_id;

alter table public.jobs
  add constraint jobs_client_contact_match_fk
    foreign key (client_id, organization_id, client_contact_id)
    references public.client_contacts(client_id, organization_id, id)
    on delete set null (client_contact_id);

create index jobs_client_contact_id_idx on public.jobs (client_contact_id);

drop function public.create_job(
  uuid, text, date, text, text, boolean, boolean, boolean, boolean, boolean,
  numeric, uuid, uuid, text
);

create function public.create_job(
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
  p_description text default null,
  p_client_contact_id uuid default null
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
    revenue, client_id, client_contact_id, responsible_employee_id, description, created_by
  ) values (
    p_organization_id, v_display_id, btrim(p_location), p_work_date, btrim(p_work_description),
    nullif(btrim(coalesce(p_name,'')), ''), p_has_production, p_has_repair, p_has_transport,
    p_has_installation, p_has_electrical, p_revenue, p_client_id, p_client_contact_id,
    p_responsible_employee_id, nullif(btrim(coalesce(p_description,'')), ''), (select auth.uid())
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

revoke all on function public.create_job(
  uuid, text, date, text, text, boolean, boolean, boolean, boolean, boolean,
  numeric, uuid, uuid, text, uuid
) from public, anon;
grant execute on function public.create_job(
  uuid, text, date, text, text, boolean, boolean, boolean, boolean, boolean,
  numeric, uuid, uuid, text, uuid
) to authenticated;