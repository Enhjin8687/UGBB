import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/router';

type Organization = {
  id: string;
  name: string;
  registration_number: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  created_at: string;
};

export default function OrganizationsPage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadOrganizations() {
    if (!supabase) {
      setError('Supabase тохиргоо хийгдээгүй байна.');
      setLoading(false);
      return;
    }

    const { data, error: loadError } = await supabase
      .from('organizations')
      .select('id, name, registration_number, phone, email, address, created_at')
      .order('created_at', { ascending: true });

    if (loadError) {
      setError(loadError.message);
    } else {
      setOrganizations((data ?? []) as Organization[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadOrganizations();
  }, []);

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError('');
    setSuccess('');

    const { data: organizationId, error: createError } = await supabase.rpc('create_organization', {
      p_name: String(form.get('name') ?? '').trim(),
      p_registration_number: String(form.get('registration_number') ?? '').trim() || null,
      p_phone: String(form.get('phone') ?? '').trim() || null,
      p_email: String(form.get('email') ?? '').trim() || null,
      p_address: String(form.get('address') ?? '').trim() || null,
    });

    if (createError) {
      setError(createError.message);
      setSaving(false);
      return;
    }

    setSuccess('Ажлын байгууллага бүртгэгдлээ. Та эзэмшигч эрхээр бүртгэгдсэн.');
    formElement.reset();
    await loadOrganizations();
    setSaving(false);
    if (organizationId) {
      await router.push('/projects');
    }
  }

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Ажлын орчны тохиргоо</p><h1>Өөрийн байгууллага</h1></div>
      </section>

      <section className="panel organization-panel">
        <div className="panel-header">
          <div><p className="eyebrow">Эхний тохиргоо</p><h2>Ажлын байгууллага бүртгэх</h2></div>
        </div>
        <p className="organization-help">
          Бүртгүүлсэн хэрэглэгч байгууллагын эзэмшигч болж, ажлын бүртгэл үүсгэх эрхтэй болно.
        </p>
        <form className="job-form-grid" onSubmit={createOrganization}>
          <label>Байгууллагын нэр <span className="required">*</span><input name="name" required minLength={2} maxLength={160} /></label>
          <label>Регистрийн дугаар<input name="registration_number" maxLength={50} /></label>
          <label>Утас<input name="phone" maxLength={40} /></label>
          <label>Имэйл<input name="email" type="email" maxLength={254} /></label>
          <label className="wide-field">Хаяг<input name="address" maxLength={300} /></label>
          {error && <p className="form-error wide-field" role="alert">{error}</p>}
          {success && <p className="form-success wide-field" role="status">{success}</p>}
          <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Бүртгэж байна…' : 'Ажлын байгууллага бүртгэх'}</button>
        </form>
      </section>

      <section className="panel organization-panel">
        <div className="panel-header">
          <div><p className="eyebrow">Supabase дахь бүртгэл</p><h2>Миний ажлын байгууллагууд</h2></div>
          <span className="admin-count">{organizations.length} бүртгэл</span>
        </div>
        {loading ? (
          <div className="empty-state">Байгууллагын мэдээлэл ачаалж байна…</div>
        ) : organizations.length === 0 ? (
          <div className="empty-state">Ажлын байгууллага бүртгэгдээгүй байна.</div>
        ) : (
          <div className="organization-list">
            {organizations.map((organization) => (
              <article className="organization-row" key={organization.id}>
                <div><strong>{organization.name}</strong><small>{organization.registration_number ? `РД: ${organization.registration_number}` : 'Регистрийн дугаар бүртгээгүй'}</small></div>
                <span>{organization.phone || organization.email || 'Холбоо барих мэдээлэлгүй'}</span>
              </article>
            ))}
          </div>
        )}
      </section>
    </Layout>
  );
}
