create or replace function private.record_job_material_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event text;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    v_event := 'MATERIAL_ADDED';
    v_reason := format(
      'Материал: %s; тоо хэмжээ: %s; нэгж үнэ: %s₮; нийт: %s₮',
      new.name, new.quantity, new.unit_price, new.total_cost
    );
    insert into public.job_status_history (
      organization_id, job_id, to_status, reason, changed_by
    ) values (
      new.organization_id, new.job_id, v_event, v_reason, (select auth.uid())
    );
    return new;
  elsif tg_op = 'UPDATE' then
    if old.name is not distinct from new.name
      and old.unit_price is not distinct from new.unit_price
      and old.quantity is not distinct from new.quantity
      and old.status is not distinct from new.status
    then
      return new;
    end if;
    v_event := 'MATERIAL_UPDATED';
    v_reason := format(
      'Материал: %s → %s; тоо хэмжээ: %s → %s; нэгж үнэ: %s₮ → %s₮; нийт: %s₮ → %s₮',
      old.name, new.name, old.quantity, new.quantity,
      old.unit_price, new.unit_price, old.total_cost, new.total_cost
    );
    insert into public.job_status_history (
      organization_id, job_id, to_status, reason, changed_by
    ) values (
      new.organization_id, new.job_id, v_event, v_reason, (select auth.uid())
    );
    return new;
  else
    v_event := 'MATERIAL_DELETED';
    v_reason := format(
      'Материал устгасан: %s; тоо хэмжээ: %s; нэгж үнэ: %s₮; нийт: %s₮',
      old.name, old.quantity, old.unit_price, old.total_cost
    );
    insert into public.job_status_history (
      organization_id, job_id, to_status, reason, changed_by
    ) values (
      old.organization_id, old.job_id, v_event, v_reason, (select auth.uid())
    );
    return old;
  end if;
end;
$$;

revoke all on function private.record_job_material_history() from public, anon, authenticated;

create trigger job_materials_record_history
after insert or update or delete on public.job_materials
for each row execute function private.record_job_material_history();

create or replace function private.record_manual_job_cost_history()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event text;
  v_reason text;
begin
  if tg_op = 'DELETE' then
    if old.source_type is not null then
      return old;
    end if;
    v_event := 'COST_DELETED';
    v_reason := format(
      'Зардал устгасан: %s; %s₮; %s',
      old.category, old.amount, coalesce(old.description, 'Тайлбаргүй')
    );
    insert into public.job_status_history (
      organization_id, job_id, to_status, reason, changed_by
    ) values (
      old.organization_id, old.job_id, v_event, v_reason, (select auth.uid())
    );
    return old;
  end if;

  if new.source_type is not null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.category is not distinct from new.category
      and old.amount is not distinct from new.amount
      and old.description is not distinct from new.description
      and old.is_estimated is not distinct from new.is_estimated
    then
      return new;
    end if;
    v_event := 'COST_UPDATED';
    v_reason := format(
      'Зардал: %s %s₮ → %s %s₮; тайлбар: %s → %s',
      old.category, old.amount, new.category, new.amount,
      coalesce(old.description, 'Тайлбаргүй'), coalesce(new.description, 'Тайлбаргүй')
    );
  else
    v_event := 'COST_ADDED';
    v_reason := format(
      'Зардал нэмсэн: %s; %s₮; %s',
      new.category, new.amount, coalesce(new.description, 'Тайлбаргүй')
    );
  end if;

  insert into public.job_status_history (
    organization_id, job_id, to_status, reason, changed_by
  ) values (
    new.organization_id, new.job_id, v_event, v_reason, (select auth.uid())
  );
  return new;
end;
$$;

revoke all on function private.record_manual_job_cost_history() from public, anon, authenticated;

create trigger job_cost_items_record_history
after insert or update or delete on public.job_cost_items
for each row execute function private.record_manual_job_cost_history();