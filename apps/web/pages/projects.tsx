import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ContactFormModal,
  type ClientContact,
} from '../components/organizations/ContactFormModal';
import {
  OrganizationFormModal,
  type ClientOrganization,
} from '../components/organizations/OrganizationFormModal';

type JobRow = {
  id: string;
  organization_id: string;
  display_id: string;
  location: string;
  work_date: string;
  work_description: string;
  name: string | null;
  has_production: boolean;
  has_repair: boolean;
  has_transport: boolean;
  has_installation: boolean;
  has_electrical: boolean;
  revenue: string | number | null;
  client_id: string | null;
  client_contact_id: string | null;
  responsible_employee_id: string | null;
  description: string | null;
  job_status: string;
  execution_status: string;
  payment_status: string;
};

type Organization = { id: string; name: string };
type Client = { id: string; name: string };
type Employee = { id: string; name: string };

const statusLabel: Record<string, string> = {
  REGISTERED: 'Бүртгэгдсэн',
  PRE_BUDGET: 'Төсөв',
  ORDER_CONFIRMED: 'Захиалга батлагдсан',
  IN_PROGRESS: 'Ажилж байна',
  FINAL_CALCULATED: 'Эцсийн тооцоо',
  ACT: 'Акт',
  INVOICE: 'Нэхэмжлэх',
  RECEIPT: 'Баримт',
  PAYMENT: 'Төлбөр',
  CLOSED: 'Хаагдсан',
  NOT_STARTED: 'Эхлээгүй',
  COMPLETED: 'Дууссан',
  UNPAID: 'Хүлээн аваагүй',
  PARTIALLY_PAID: 'Хэсэгчлэн хүлээн авсан',
  PAID: 'Бүрэн хүлээн авсан',
  DRAFT: 'Ноорог',
  APPROVED: 'Батлагдсан',
  PENDING: 'Хүлээгдэж байна',
  NOT_REQUIRED: 'Шаардлагагүй',
  NOT_SENT: 'Илгээгээгүй',
  SENT: 'Илгээсэн',
  NOT_REGISTERED: 'Бүртгээгүй',
};

function formatMoney(value: string | number | null) {
  if (value === null || value === undefined) return 'Үнэ бүртгээгүй';
  const number = Number(value);
  if (!Number.isFinite(number)) return 'Үнэ бүртгээгүй';
  return `${number.toLocaleString('mn-MN')}₮`;
}

function formatPaymentStatus(job: Pick<JobRow, 'revenue' | 'payment_status'>) {
  if (job.revenue === null && job.payment_status === 'PARTIALLY_PAID') {
    return 'Нийт үнэ бүртгэсний дараа тооцно';
  }
  return statusLabel[job.payment_status] ?? job.payment_status;
}

function friendlyJobError(message: string, code?: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes('job_sequences')) return 'Ажлын дугаар үүсгэхэд өгөгдлийн сангийн шинэчлэл шаардлагатай байна.';
  if (normalized.includes('row-level security') || normalized.includes('permission denied') || code === '42501') {
    return 'Танд энэ ажилд өөрчлөлт хийх эрх хүрэлцэхгүй байна.';
  }
  if (message.includes('JOB_CLOSE_REQUIREMENTS_NOT_MET')) {
    return 'Ажил архивлахын өмнө гүйцэтгэл, тооцоо, акт, нэхэмжлэх, баримт, төлбөрийг бүрэн болгоно уу.';
  }
  if (code === '23505') return 'Ийм бүртгэл өмнө нь байна.';
  if (code === '23503') return 'Байгууллага, харилцах хүн эсвэл ажилтны сонголтоо шалгана уу.';
  if (code === '23514' || code === '22P02') return 'Оруулсан мэдээллээ шалгаад дахин оролдоно уу.';
  return 'Үйлдэл амжилтгүй боллоо. Техникийн дэлгэрэнгүйг нээнэ үү.';
}

export default function ProjectsPage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientContacts, setClientContacts] = useState<ClientContact[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientContactId, setClientContactId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showOrganizationModal, setShowOrganizationModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [editingJob, setEditingJob] = useState<JobRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [search, setSearch] = useState('');

  function reportJobError(message: string, code?: string) {
    setError(friendlyJobError(message, code));
    setErrorDetail(message);
  }

  async function load() {
    if (!supabase) {
      setError('Supabase тохиргоо хийгдээгүй байна.');
      setErrorDetail('');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setErrorDetail('');
    const [{ data: orgs, error: orgError }, { data: jobRows, error: jobError }] =
      await Promise.all([
        supabase.from('organizations').select('id, name').order('name'),
        supabase.from('jobs').select('id, organization_id, display_id, location, work_date, work_description, name, has_production, has_repair, has_transport, has_installation, has_electrical, revenue, client_id, client_contact_id, responsible_employee_id, description, job_status, execution_status, payment_status').order('work_date', { ascending: false }),
      ]);
    if (orgError || jobError) {
      const requestError = orgError ?? jobError;
      reportJobError(requestError?.message ?? 'Ажлын мэдээлэл уншиж чадсангүй.', requestError?.code);
      setLoading(false);
      return;
    }
    const availableOrganizations = (orgs ?? []) as Organization[];
    setOrganizations(availableOrganizations);
    setJobs((jobRows ?? []) as JobRow[]);
    const selected = availableOrganizations.some((organization) => organization.id === organizationId)
      ? organizationId
      : availableOrganizations[0]?.id ?? '';
    setOrganizationId(selected);
    if (selected) {
      const [{ data: clientRows, error: clientsError }, { data: employeeRows, error: employeesError }] = await Promise.all([
        supabase.from('clients').select('id, name').eq('organization_id', selected).order('name'),
        supabase.from('employees').select('id, name').eq('organization_id', selected).eq('active', true).order('name'),
      ]);
      if (clientsError || employeesError) {
        const requestError = clientsError ?? employeesError;
        reportJobError(requestError?.message ?? 'Сонголтын мэдээлэл уншиж чадсангүй.', requestError?.code);
        setLoading(false);
        return;
      }
      setClients((clientRows ?? []) as Client[]);
      setEmployees((employeeRows ?? []) as Employee[]);
    } else {
      setClients([]);
      setEmployees([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    let active = true;
    async function loadClientContacts() {
      if (!supabase || !clientId) {
        setClientContacts([]);
        if (!clientId) setClientContactId('');
        return;
      }

      const { data, error: contactsError } = await supabase
        .from('client_contacts')
        .select('id, organization_id, client_id, name, phone, email, notes')
        .eq('client_id', clientId)
        .order('name');

      if (!active) return;
      if (contactsError) {
        reportJobError(contactsError.message, contactsError.code);
        setClientContacts([]);
        setClientContactId('');
        return;
      }
      const rows = (data ?? []) as ClientContact[];
      setClientContacts(rows);
      setClientContactId((current) =>
        rows.some((contact) => contact.id === current) ? current : '',
      );
    }

    void loadClientContacts();
    return () => { active = false; };
  }, [clientId]);

  useEffect(() => {
    if (router.isReady && router.query.new === '1' && organizationId) {
      setShowForm(true);
    }
  }, [organizationId, router]);

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError('');
    setErrorDetail('');
    const payload = {
      p_organization_id: organizationId,
      p_location: String(form.get('location') ?? '').trim(),
      p_work_date: String(form.get('work_date') ?? ''),
      p_work_description: String(form.get('work_description') ?? '').trim(),
      p_name: String(form.get('name') ?? '').trim() || null,
      p_has_production: form.get('has_production') === 'on',
      p_has_repair: form.get('has_repair') === 'on',
      p_has_transport: form.get('has_transport') === 'on',
      p_has_installation: form.get('has_installation') === 'on',
      p_has_electrical: form.get('has_electrical') === 'on',
      p_revenue: form.get('revenue') ? Number(form.get('revenue')) : null,
      p_client_id: clientId || null,
      p_client_contact_id: clientContactId || null,
      p_responsible_employee_id: form.get('responsible_employee_id') ? String(form.get('responsible_employee_id')) : null,
      p_description: String(form.get('description') ?? '').trim() || null,
    };
    const result = editingJob
      ? await supabase.from('jobs').update({
          location: payload.p_location,
          work_date: payload.p_work_date,
          work_description: payload.p_work_description,
          name: payload.p_name,
          has_production: payload.p_has_production,
          has_repair: payload.p_has_repair,
          has_transport: payload.p_has_transport,
          has_installation: payload.p_has_installation,
          has_electrical: payload.p_has_electrical,
          revenue: payload.p_revenue,
          client_id: payload.p_client_id,
          client_contact_id: payload.p_client_contact_id,
          responsible_employee_id: payload.p_responsible_employee_id,
          description: payload.p_description,
        }).eq('id', editingJob.id).select('id').maybeSingle()
      : await supabase.rpc('create_job', payload);
    if (result.error) {
      reportJobError(result.error.message, result.error.code);
      setSaving(false);
      return;
    }
    if (editingJob && !result.data) {
      reportJobError('Ажлын мэдээлэл өөрчлөгдсөнгүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
      setSaving(false);
      return;
    }
    setShowForm(false);
    setEditingJob(null);
    setSaving(false);
    formElement.reset();
    await load();
  }

  async function editJob(job: JobRow) {
    if (!supabase) return;
    setSaving(true);
    setError('');
    setErrorDetail('');
    const [{ data: clientRows, error: clientsError }, { data: employeeRows, error: employeesError }] = await Promise.all([
      supabase.from('clients').select('id, name').eq('organization_id', job.organization_id).order('name'),
      supabase.from('employees').select('id, name').eq('organization_id', job.organization_id).eq('active', true).order('name'),
    ]);
    if (clientsError || employeesError) {
      const requestError = clientsError ?? employeesError;
      reportJobError(requestError?.message ?? 'Сонголтын мэдээлэл уншиж чадсангүй.', requestError?.code);
      setSaving(false);
      return;
    }
    let contactRows: ClientContact[] = [];
    if (job.client_id) {
      const { data, error: contactsError } = await supabase
        .from('client_contacts')
        .select('id, organization_id, client_id, name, phone, email, notes')
        .eq('client_id', job.client_id)
        .order('name');
      if (contactsError) {
        reportJobError(contactsError.message, contactsError.code);
        setSaving(false);
        return;
      }
      contactRows = (data ?? []) as ClientContact[];
    }
    setClients((clientRows ?? []) as Client[]);
    setClientContacts(contactRows);
    setEmployees((employeeRows ?? []) as Employee[]);
    setOrganizationId(job.organization_id);
    setClientId(job.client_id ?? '');
    setClientContactId(job.client_contact_id ?? '');
    setEditingJob(job);
    setShowForm(true);
    setSaving(false);
  }

  function handleOrganizationSaved(organization: ClientOrganization) {
    setClients((current) =>
      [...current.filter((client) => client.id !== organization.id), organization]
        .sort((a, b) => a.name.localeCompare(b.name, 'mn')),
    );
    setClientId(organization.id);
    setClientContactId('');
    setShowOrganizationModal(false);
  }

  function handleContactSaved(contact: ClientContact) {
    setClientContacts((current) =>
      [...current.filter((item) => item.id !== contact.id), contact]
        .sort((a, b) => a.name.localeCompare(b.name, 'mn')),
    );
    setClientContactId(contact.id);
    setShowContactModal(false);
  }

  async function archiveJob(job: JobRow) {
    if (!supabase || !window.confirm(`${job.display_id} ажлыг хааж архивлах уу? Бүртгэл, санхүүгийн түүх хадгалагдана.`)) return;
    setSaving(true);
    setError('');
    setErrorDetail('');
    const { data, error: closeError } = await supabase.rpc('close_job_with_audit', {
      p_job_id: job.id,
      p_reason: null,
    });
    setSaving(false);
    if (closeError) {
      reportJobError(closeError.message, closeError.code);
      return;
    }
    const result = data as { success?: boolean; blockers?: string[] } | null;
    if (!result?.success) {
      reportJobError(`JOB_CLOSE_REQUIREMENTS_NOT_MET: ${(result?.blockers ?? []).join('; ')}`);
      return;
    }
    await load();
  }

  const filteredJobs = jobs.filter((job) =>
    `${job.display_id} ${job.location} ${job.work_description} ${job.name ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Ажлын бүртгэл ба явц</p><h1>Ажлууд</h1></div>
        <div className="header-actions">
          <input className="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ажил хайх" />
          <button
            className="primary-button"
            onClick={() => {
              setEditingJob(null);
              setClientId('');
              setClientContactId('');
              setClientContacts([]);
              setShowForm(true);
            }}
            disabled={!organizationId}
          >
            + Шинэ ажил
          </button>
        </div>
      </section>
      {error && <div className="form-error" role="alert"><p>{error}</p>{errorDetail && <details><summary>Алдааны дэлгэрэнгүй</summary><code>{errorDetail}</code></details>}</div>}
      {organizations.length === 0 && !loading && (
        <div className="empty-state wide-empty">
          <div>Байгууллага бүртгэгдээгүй байна. Ажил үүсгэхийн өмнө байгууллага бүртгэнэ үү.<br /><Link href="/organizations">Байгууллага бүртгэх</Link></div>
        </div>
      )}
      {showForm && (
        <form key={editingJob?.id ?? 'new-job'} className="job-create-panel" onSubmit={createJob}>
          <div className="panel-header"><div><p className="eyebrow">{editingJob ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p><h2>Ажлын үндсэн мэдээлэл</h2></div><button type="button" className="text-button" onClick={() => { setShowForm(false); setEditingJob(null); }}>Хаах</button></div>
          <div className="job-form-grid">
            <label>Ажлын нэр<input name="name" placeholder="Жишээ: Оффисын ширээ угсралт" defaultValue={editingJob?.name ?? ''} /></label>
            <label>Хаана <span className="required">*</span><input name="location" required defaultValue={editingJob?.location ?? ''} /></label>
            <label>Огноо <span className="required">*</span><input name="work_date" type="date" required defaultValue={editingJob?.work_date ?? new Date().toISOString().slice(0, 10)} /></label>
            <label>Юу хийх <span className="required">*</span><input name="work_description" required defaultValue={editingJob?.work_description ?? ''} /></label>
          </div>
          <div className="job-form-grid job-contract-price">
            <label>Ажлын нийт үнэ<input name="revenue" type="number" min="0" step="0.01" placeholder="Гэрээгээр тохирсон нийт дүн" defaultValue={editingJob?.revenue ?? ''} /></label>
            <p className="job-hint">Энд гэрээгээр тохирсон нийт үнийг оруулна. Нийт дүн танай байгууллагын дансанд бүрэн орсны дараа “Захиалагчийн төлбөр” хэсэгт нэг удаа бүртгэнэ.</p>
          </div>
          <fieldset className="task-checkboxes job-task-type">
            <legend>Ажлын төрөл <span className="optional">(сонголтоор)</span></legend>
            <p>Сонгоогүй бол гүйцэтгэлийг ажлын дэлгэрэнгүй хэсэгт гараар дуусгаж болно.</p>
            <label><input type="checkbox" name="has_production" defaultChecked={editingJob?.has_production ?? false} /> Үйлдвэрлэл</label>
            <label><input type="checkbox" name="has_repair" defaultChecked={editingJob?.has_repair ?? false} /> Засвар</label>
            <label><input type="checkbox" name="has_transport" defaultChecked={editingJob?.has_transport ?? false} /> Зөөвөрлөлт</label>
            <label><input type="checkbox" name="has_installation" defaultChecked={editingJob?.has_installation ?? false} /> Угсралт</label>
            <label><input type="checkbox" name="has_electrical" defaultChecked={editingJob?.has_electrical ?? false} /> Цахилгааны холболт</label>
          </fieldset>
          <div className="job-form-grid job-company-fields">
            <div className="job-association-field">
              <label htmlFor="job-client-id">Байгууллага</label>
              <select
                id="job-client-id"
                name="client_id"
                value={clientId}
                onChange={(event) => {
                  setClientId(event.target.value);
                  setClientContactId('');
                  setClientContacts([]);
                }}
              >
                <option value="">Сонгоогүй</option>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
              <button type="button" className="text-button" onClick={() => setShowOrganizationModal(true)}>
                + Шинэ байгууллага
              </button>
            </div>
            <div className="job-association-field">
              <label htmlFor="job-client-contact-id">Харилцах хүн</label>
              <select
                id="job-client-contact-id"
                name="client_contact_id"
                value={clientContactId}
                disabled={!clientId}
                onChange={(event) => setClientContactId(event.target.value)}
              >
                <option value="">
                  {!clientId ? 'Эхлээд байгууллага сонгоно уу' : clientContacts.length ? 'Сонгоогүй' : 'Хүн бүртгэгдээгүй'}
                </option>
                {clientContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
              </select>
              <button
                type="button"
                className="text-button"
                disabled={!clientId}
                onClick={() => setShowContactModal(true)}
              >
                + Шинэ хүн
              </button>
            </div>
          </div>
          <details className="job-optional-fields" open={Boolean(editingJob)}>
            <summary>Нэмэлт мэдээлэл — хариуцагч, тайлбар</summary>
            <div className="job-form-grid">
              <label>Хариуцсан ажилтан<select name="responsible_employee_id" defaultValue={editingJob?.responsible_employee_id ?? ''}><option value="">Сонгоогүй</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></label>
              <label className="wide-field">Тайлбар<textarea name="description" rows={2} defaultValue={editingJob?.description ?? ''} /></label>
            </div>
          </details>
          <div className="job-form-actions"><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditingJob(null); }}>Цуцлах</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingJob ? 'Өөрчлөлт хадгалах' : 'Ажил бүртгэх'}</button></div>
        </form>
      )}
      {showOrganizationModal && organizationId && (
        <OrganizationFormModal
          tenantOrganizationId={organizationId}
          onClose={() => setShowOrganizationModal(false)}
          onSaved={handleOrganizationSaved}
        />
      )}
      {showContactModal && organizationId && clientId && (
        <ContactFormModal
          tenantOrganizationId={organizationId}
          clientId={clientId}
          onClose={() => setShowContactModal(false)}
          onSaved={handleContactSaved}
        />
      )}
      <section className="project-grid">
        {loading ? (
          <div className="empty-state wide-empty">Ажлын жагсаалт ачаалж байна…</div>
        ) : filteredJobs.length === 0 ? (
          <div className="empty-state wide-empty">Одоохондоо ажил бүртгэгдээгүй байна.</div>
        ) : filteredJobs.map((job) => (
          <article className="project-card" key={job.id}>
            <div className="project-card-header">
              <span>{job.display_id}</span>
              <span className="status purple">{statusLabel[job.job_status] ?? job.job_status}</span>
            </div>
            <h2>{job.name || job.work_description}</h2>
            <p>{job.location}</p>
            <div className="project-meta"><span>{job.work_date}</span><strong>{formatMoney(job.revenue)}</strong></div>
            <div className="job-card-status">
              <span>Гүйцэтгэл: {statusLabel[job.execution_status] ?? job.execution_status}</span>
              <span>Захиалагчийн төлбөр: {formatPaymentStatus(job)}</span>
            </div>
            <Link className="secondary-button full job-detail-link" href={`/projects/${job.id}`}>Ажлын мэдээлэл</Link>
            <div className="job-card-actions">
              <button className="secondary-button" onClick={() => void editJob(job)} disabled={saving || job.job_status === 'CLOSED'}>Засах</button>
              {job.job_status === 'CLOSED'
                ? <span className="status">Архивласан</span>
                : <button className="secondary-button" onClick={() => void archiveJob(job)} disabled={saving}>Архивлах</button>}
            </div>
          </article>
        ))}
      </section>
    </Layout>
  );
}
