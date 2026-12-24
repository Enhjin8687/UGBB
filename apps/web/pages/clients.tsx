import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import {
  OrganizationFormModal,
  type ClientOrganization,
} from '../components/organizations/OrganizationFormModal';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';

type TenantOrganization = { id: string; name: string };
type OrganizationRow = ClientOrganization & {
  contacts: Array<{ id: string }>;
};

export default function OrganizationsPage() {
  const supabase = getSupabaseBrowserClient();
  const [tenantOrganizations, setTenantOrganizations] = useState<TenantOrganization[]>([]);
  const [tenantOrganizationId, setTenantOrganizationId] = useState('');
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadTenantOrganizations() {
      if (!supabase) {
        setError('Системийн мэдээлэл бэлэн биш байна. Дахин нэвтэрч оролдоно уу.');
        setLoading(false);
        return;
      }

      const { data, error: loadError } = await supabase
        .from('organizations')
        .select('id, name')
        .order('name');

      if (!active) return;
      if (loadError) {
        console.error('Байгууллагын жагсаалт унших хүсэлт бүтэлгүй:', loadError.message);
        setError('Байгууллагын мэдээлэл ачаалж чадсангүй.');
        setLoading(false);
        return;
      }

      const rows = (data ?? []) as TenantOrganization[];
      setTenantOrganizations(rows);
      setTenantOrganizationId((current) =>
        rows.some((organization) => organization.id === current)
          ? current
          : rows[0]?.id ?? '',
      );
      if (rows.length === 0) setLoading(false);
    }

    void loadTenantOrganizations();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadOrganizations() {
      if (!supabase || !tenantOrganizationId) {
        setOrganizations([]);
        if (tenantOrganizations.length > 0) setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      const { data, error: loadError } = await supabase
        .from('clients')
        .select('id, organization_id, name, registration_number, notes, contacts:client_contacts(id)')
        .eq('organization_id', tenantOrganizationId)
        .order('name');

      if (!active) return;
      if (loadError) {
        console.error('Харилцагч байгууллагын жагсаалт унших хүсэлт бүтэлгүй:', loadError.message);
        setError('Байгууллагын мэдээлэл ачаалж чадсангүй.');
      } else {
        setOrganizations((data ?? []) as OrganizationRow[]);
      }
      setLoading(false);
    }

    void loadOrganizations();
    return () => { active = false; };
  }, [tenantOrganizationId, tenantOrganizations.length]);

  const filteredOrganizations = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return organizations;
    return organizations.filter((organization) =>
      `${organization.name} ${organization.registration_number ?? ''}`
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [organizations, search]);

  function handleSaved(organization: ClientOrganization) {
    setOrganizations((current) => [
      ...current.filter((item) => item.id !== organization.id),
      { ...organization, contacts: current.find((item) => item.id === organization.id)?.contacts ?? [] },
    ].sort((a, b) => a.name.localeCompare(b.name, 'mn')));
    setShowForm(false);
  }

  return (
    <Layout>
      <section className="page-heading organizations-heading">
        <div>
          <p className="eyebrow">Харилцагч байгууллагын бүртгэл</p>
          <h1>Байгууллагууд</h1>
        </div>
        <div className="header-actions">
          {tenantOrganizations.length > 1 && (
            <label className="visually-hidden" htmlFor="tenant-organization">Ажлын байгууллага</label>
          )}
          {tenantOrganizations.length > 1 && (
            <select
              id="tenant-organization"
              aria-label="Ажлын байгууллага сонгох"
              value={tenantOrganizationId}
              onChange={(event) => setTenantOrganizationId(event.target.value)}
            >
              {tenantOrganizations.map((organization) => (
                <option key={organization.id} value={organization.id}>{organization.name}</option>
              ))}
            </select>
          )}
          {tenantOrganizationId && (
            <button className="primary-button" onClick={() => setShowForm(true)}>
              + Байгууллага нэмэх
            </button>
          )}
        </div>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      {!loading && tenantOrganizations.length === 0 && !error && (
        <section className="panel organizations-empty">
          <h2>Ажлын байгууллага бүртгэгдээгүй байна</h2>
          <p>Эхлээд системд өөрийн байгууллагыг бүртгүүлнэ үү.</p>
          <Link className="primary-button" href="/organizations">Өөрийн байгууллага бүртгэх</Link>
        </section>
      )}

      {tenantOrganizationId && (
        <>
          <section className="panel organizations-list-panel">
            <div className="panel-header organizations-list-header">
              <div>
                <p className="eyebrow">{organizations.length} бүртгэл</p>
                <h2>Бүртгэлтэй байгууллагууд</h2>
              </div>
              <input
                className="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Нэр, регистрээр хайх"
                aria-label="Байгууллагын нэр эсвэл регистрээр хайх"
              />
            </div>

            {loading ? (
              <div className="empty-state">Мэдээлэл ачаалж байна…</div>
            ) : error ? (
              <div className="empty-state">Мэдээллийг харуулах боломжгүй байна.</div>
            ) : filteredOrganizations.length === 0 ? (
              <div className="empty-state">
                {search ? 'Хайлтад тохирох байгууллага олдсонгүй.' : 'Одоогоор байгууллага бүртгэгдээгүй байна.'}
              </div>
            ) : (
              <>
                <div className="organization-table organization-table-head" aria-hidden="true">
                  <span>Байгууллагын нэр</span><span>Регистр</span><span>Харилцах хүний тоо</span><span>Үйлдэл</span>
                </div>
                <div className="organization-table-body">
                  {filteredOrganizations.map((organization) => (
                    <div className="organization-table organization-table-row" key={organization.id}>
                      <Link className="organization-table-name" href={`/clients/${organization.id}`}>
                        {organization.name}
                      </Link>
                      <span>{organization.registration_number || '—'}</span>
                      <span>{organization.contacts?.length ?? 0}</span>
                      <Link className="secondary-button organization-open" href={`/clients/${organization.id}`}>Нээх</Link>
                    </div>
                  ))}
                </div>
                <div className="organization-mobile-list">
                  {filteredOrganizations.map((organization) => (
                    <article className="organization-mobile-card" key={organization.id}>
                      <Link href={`/clients/${organization.id}`} className="organization-table-name">
                        {organization.name}
                      </Link>
                      <span>Регистр: {organization.registration_number || '—'}</span>
                      <span>Харилцах хүн: {organization.contacts?.length ?? 0}</span>
                      <Link className="secondary-button" href={`/clients/${organization.id}`}>Дэлгэрэнгүй</Link>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}

      {showForm && tenantOrganizationId && (
        <OrganizationFormModal
          tenantOrganizationId={tenantOrganizationId}
          onClose={() => setShowForm(false)}
          onSaved={handleSaved}
        />
      )}
    </Layout>
  );
}
