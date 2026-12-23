import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';

type Organization = { id: string; name: string };
type Client = {
  id: string;
  organization_id: string;
  name: string;
  registration_number: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
};

export default function ClientsPage() {
  const supabase = getSupabaseBrowserClient();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadOrganizations() {
      if (!supabase) {
        setError('Supabase тохиргоо хийгдээгүй байна.');
        setLoading(false);
        return;
      }
      const { data, error: loadError } = await supabase
        .from('organizations')
        .select('id, name')
        .order('name');
      if (loadError) {
        setError(loadError.message);
      } else {
        const rows = (data ?? []) as Organization[];
        setOrganizations(rows);
        setOrganizationId((current) => current || rows[0]?.id || '');
      }
      setLoading(false);
    }
    void loadOrganizations();
  }, []);

  useEffect(() => {
    async function loadClients() {
      if (!supabase || !organizationId) {
        setClients([]);
        return;
      }
      setLoading(true);
      const { data, error: loadError } = await supabase
        .from('clients')
        .select('id, organization_id, name, registration_number, contact_name, phone, email, address')
        .eq('organization_id', organizationId)
        .order('name');
      if (loadError) {
        setError(loadError.message);
      } else {
        setClients((data ?? []) as Client[]);
      }
      setLoading(false);
    }
    void loadClients();
  }, [organizationId]);

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !organizationId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const targetOrganizationId = editingClient?.organization_id ?? organizationId;
    setSaving(true);
    setError('');
    const payload = {
      organization_id: editingClient?.organization_id ?? organizationId,
      name: String(form.get('name') ?? '').trim(),
      registration_number: String(form.get('registration_number') ?? '').trim() || null,
      contact_name: String(form.get('contact_name') ?? '').trim() || null,
      phone: String(form.get('phone') ?? '').trim() || null,
      email: String(form.get('email') ?? '').trim() || null,
      address: String(form.get('address') ?? '').trim() || null,
    };
    const result = editingClient
      ? await supabase.from('clients').update(payload).eq('id', editingClient.id)
      : await supabase.from('clients').insert(payload);
    if (result.error) {
      setError(result.error.message);
      setSaving(false);
      return;
    }
    formElement.reset();
    setShowForm(false);
    setEditingClient(null);
    setSaving(false);
    const { data, error: loadError } = await supabase
      .from('clients')
      .select('id, organization_id, name, registration_number, contact_name, phone, email, address')
      .eq('organization_id', targetOrganizationId)
      .order('name');
    if (loadError) setError(loadError.message);
    else setClients((data ?? []) as Client[]);
  }

  async function deleteClient(client: Client) {
    if (!supabase || !window.confirm(`"${client.name}" харилцагчийг устгах уу? Ажил болон төслийн холбоосууд сална.`)) return;
    setSaving(true);
    setError('');
    const { error: deleteError } = await supabase.from('clients').delete().eq('id', client.id);
    if (deleteError) {
      setError(deleteError.message);
      setSaving(false);
      return;
    }
    const { data, error: loadError } = await supabase
      .from('clients')
      .select('id, organization_id, name, registration_number, contact_name, phone, email, address')
      .eq('organization_id', client.organization_id)
      .order('name');
    if (loadError) setError(loadError.message);
    else setClients((data ?? []) as Client[]);
    setSaving(false);
  }

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Байгууллагын мэдээлэл</p><h1>Харилцагч</h1></div>
        <div className="header-actions">
          {organizations.length > 1 && (
            <select aria-label="Байгууллага сонгох" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} disabled={showForm}>
              {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
            </select>
          )}
          <button className="primary-button" onClick={() => { setEditingClient(null); setShowForm(true); }} disabled={!organizationId}>+ Харилцагч нэмэх</button>
        </div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {organizations.length === 0 && !loading && (
        <div className="empty-state wide-empty">Эхлээд <Link href="/organizations">байгууллага бүртгэнэ үү</Link>.</div>
      )}
      {showForm && (
        <form key={editingClient?.id ?? 'new-client'} className="job-create-panel" onSubmit={saveClient}>
          <div className="panel-header"><div><p className="eyebrow">{editingClient ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p><h2>Харилцагчийн мэдээлэл</h2></div><button type="button" className="text-button" onClick={() => { setShowForm(false); setEditingClient(null); }}>Хаах</button></div>
          <div className="job-form-grid">
            <label>Нэр <span className="required">*</span><input name="name" required maxLength={200} defaultValue={editingClient?.name ?? ''} /></label>
            <label>Регистрийн дугаар<input name="registration_number" maxLength={50} defaultValue={editingClient?.registration_number ?? ''} /></label>
            <label>Холбоо барих хүн<input name="contact_name" maxLength={160} defaultValue={editingClient?.contact_name ?? ''} /></label>
            <label>Утас<input name="phone" maxLength={40} defaultValue={editingClient?.phone ?? ''} /></label>
            <label>Имэйл<input name="email" type="email" maxLength={254} defaultValue={editingClient?.email ?? ''} /></label>
            <label>Хаяг<input name="address" maxLength={300} defaultValue={editingClient?.address ?? ''} /></label>
          </div>
          <div className="job-form-actions"><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditingClient(null); }}>Цуцлах</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingClient ? 'Өөрчлөлт хадгалах' : 'Харилцагч бүртгэх'}</button></div>
        </form>
      )}
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Нийт {clients.length} харилцагч</p><h2>Бүртгэлтэй байгууллагууд</h2></div>
        </div>
        <div className="client-grid">
          {loading ? <div className="empty-state wide-empty">Харилцагчийн мэдээлэл ачаалж байна…</div> : clients.length === 0 ? (
            <div className="empty-state wide-empty">Одоохондоо харилцагч бүртгэгдээгүй байна.</div>
          ) : clients.map((client) => (
            <article className="client-card" key={client.id}>
              <div className="client-avatar">{client.name.slice(0, 2)}</div>
              <div className="client-name"><strong>{client.name}</strong><small>РД: {client.registration_number || 'Бүртгээгүй'}</small></div>
              <dl>
                <div><dt>Холбоо барих</dt><dd>{client.contact_name || '—'}</dd></div>
                <div><dt>Утас</dt><dd>{client.phone || '—'}</dd></div>
                <div><dt>Имэйл</dt><dd>{client.email || '—'}</dd></div>
                <div><dt>Хаяг</dt><dd>{client.address || '—'}</dd></div>
              </dl>
              <div className="client-card-actions">
                <button className="secondary-button" onClick={() => { setOrganizationId(client.organization_id); setEditingClient(client); setShowForm(true); }} disabled={saving}>Засах</button>
                <button className="secondary-button" onClick={() => void deleteClient(client)} disabled={saving}>Устгах</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </Layout>
  );
}
