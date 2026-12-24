import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { Layout } from '../../components/Layout';
import {
  ContactFormModal,
  type ClientContact,
} from '../../components/organizations/ContactFormModal';
import {
  OrganizationFormModal,
  type ClientOrganization,
} from '../../components/organizations/OrganizationFormModal';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

export default function OrganizationDetailsPage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const [organization, setOrganization] = useState<ClientOrganization | null>(null);
  const [contacts, setContacts] = useState<ClientContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showOrganizationForm, setShowOrganizationForm] = useState(false);
  const [editingContact, setEditingContact] = useState<ClientContact | null>(null);
  const [showContactForm, setShowContactForm] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOrganization() {
      if (!router.isReady || typeof router.query.id !== 'string') return;
      if (!supabase) {
        setError('Системийн мэдээлэл бэлэн биш байна. Дахин нэвтэрч оролдоно уу.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');
      const { data: organizationData, error: organizationError } = await supabase
        .from('clients')
        .select('id, organization_id, name, registration_number, notes')
        .eq('id', router.query.id)
        .maybeSingle();

      if (!active) return;
      if (organizationError) {
        console.error('Байгууллагын мэдээлэл унших хүсэлт бүтэлгүй:', organizationError.message);
        setError('Байгууллагын мэдээлэл ачаалж чадсангүй.');
        setLoading(false);
        return;
      }
      if (!organizationData) {
        setError('Байгууллага олдсонгүй эсвэл харах эрх хүрэлцэхгүй байна.');
        setLoading(false);
        return;
      }

      const clientOrganization = organizationData as ClientOrganization;
      const { data: contactRows, error: contactsError } = await supabase
        .from('client_contacts')
        .select('id, organization_id, client_id, name, phone, email, notes')
        .eq('client_id', clientOrganization.id)
        .order('name');

      if (!active) return;
      if (contactsError) {
        console.error('Харилцах хүмүүс унших хүсэлт бүтэлгүй:', contactsError.message);
        setError('Харилцах хүмүүсийн мэдээлэл ачаалж чадсангүй.');
      } else {
        setOrganization(clientOrganization);
        setContacts((contactRows ?? []) as ClientContact[]);
      }
      setLoading(false);
    }

    void loadOrganization();
    return () => { active = false; };
  }, [router.isReady, router.query.id]);

  function saveOrganization(updated: ClientOrganization) {
    setOrganization(updated);
    setShowOrganizationForm(false);
  }

  function saveContact(updated: ClientContact) {
    setContacts((current) =>
      [...current.filter((contact) => contact.id !== updated.id), updated]
        .sort((a, b) => a.name.localeCompare(b.name, 'mn')),
    );
    setEditingContact(null);
    setShowContactForm(false);
  }

  return (
    <Layout>
      <div className="organization-breadcrumb"><Link href="/clients">← Байгууллагууд</Link></div>
      {loading ? (
        <div className="panel empty-state">Мэдээлэл ачаалж байна…</div>
      ) : error ? (
        <div className="panel organization-detail-error" role="alert">{error}</div>
      ) : organization ? (
        <>
          <section className="page-heading organization-detail-heading">
            <div>
              <p className="eyebrow">Байгууллагын мэдээлэл</p>
              <h1>{organization.name}</h1>
            </div>
            <button className="secondary-button" onClick={() => setShowOrganizationForm(true)}>Байгууллага засах</button>
          </section>

          <section className="panel organization-summary">
            <dl>
              <div><dt>Регистрийн дугаар</dt><dd>{organization.registration_number || 'Бүртгээгүй'}</dd></div>
              <div className="organization-summary-notes"><dt>Тайлбар</dt><dd>{organization.notes || 'Тайлбар оруулаагүй'}</dd></div>
            </dl>
          </section>

          <section className="panel organization-contacts-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">{contacts.length} хүн</p>
                <h2>Харилцах хүмүүс</h2>
              </div>
              <button
                className="primary-button"
                onClick={() => { setEditingContact(null); setShowContactForm(true); }}
              >
                + Хүн нэмэх
              </button>
            </div>
            {contacts.length === 0 ? (
              <div className="empty-state">Одоогоор харилцах хүн бүртгэгдээгүй байна.</div>
            ) : (
              <>
                <div className="contact-table contact-table-head" aria-hidden="true">
                  <span>Нэр</span><span>Утас</span><span>Имэйл</span><span>Тайлбар</span><span>Үйлдэл</span>
                </div>
                <div className="contact-table-body">
                  {contacts.map((contact) => (
                    <div className="contact-table contact-table-row" key={contact.id}>
                      <strong>{contact.name}</strong>
                      <span>{contact.phone || '—'}</span>
                      <span>{contact.email || '—'}</span>
                      <span>{contact.notes || '—'}</span>
                      <button
                        className="secondary-button"
                        onClick={() => { setEditingContact(contact); setShowContactForm(true); }}
                      >
                        Засах
                      </button>
                    </div>
                  ))}
                </div>
                <div className="contact-mobile-list">
                  {contacts.map((contact) => (
                    <article className="contact-mobile-card" key={contact.id}>
                      <strong>{contact.name}</strong>
                      <span>Утас: {contact.phone || '—'}</span>
                      <span>Имэйл: {contact.email || '—'}</span>
                      <span>Тайлбар: {contact.notes || '—'}</span>
                      <button
                        className="secondary-button"
                        onClick={() => { setEditingContact(contact); setShowContactForm(true); }}
                      >
                        Засах
                      </button>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
          {showOrganizationForm && (
            <OrganizationFormModal
              tenantOrganizationId={organization.organization_id}
              initialValue={organization}
              onClose={() => setShowOrganizationForm(false)}
              onSaved={saveOrganization}
            />
          )}
          {showContactForm && (
            <ContactFormModal
              tenantOrganizationId={organization.organization_id}
              clientId={organization.id}
              initialValue={editingContact}
              onClose={() => { setShowContactForm(false); setEditingContact(null); }}
              onSaved={saveContact}
            />
          )}
        </>
      ) : null}
    </Layout>
  );
}
