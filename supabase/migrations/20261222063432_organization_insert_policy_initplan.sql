drop policy if exists organization_insert on public.organizations;
create policy organization_insert on public.organizations
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and nullif((select auth.jwt() ->> 'email'), '') is not null
  and lower(coalesce((select auth.jwt() ->> 'is_anonymous'), 'false')) <> 'true'
);