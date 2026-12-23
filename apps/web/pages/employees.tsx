import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';

type Organization = { id: string; name: string };
type Employee = {
  id: string;
  organization_id: string;
  name: string;
  phone: string | null;
  pay_type: 'fixed' | 'hourly' | 'project';
  hourly_rate: number | string;
  active: boolean;
};

const payTypeLabels: Record<Employee['pay_type'], string> = {
  fixed: 'Тогтмол',
  hourly: 'Цагаар',
  project: 'Ажлаар',
};

export default function EmployeesPage() {
  const supabase = getSupabaseBrowserClient();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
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
    async function loadEmployees() {
      if (!supabase || !organizationId) {
        setEmployees([]);
        return;
      }
      setLoading(true);
      const { data, error: loadError } = await supabase
        .from('employees')
        .select('id, organization_id, name, phone, pay_type, hourly_rate, active')
        .eq('organization_id', organizationId)
        .order('name');
      if (loadError) {
        setError(loadError.message);
      } else {
        setEmployees((data ?? []) as Employee[]);
      }
      setLoading(false);
    }
    void loadEmployees();
  }, [organizationId]);

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !organizationId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const targetOrganizationId = editingEmployee?.organization_id ?? organizationId;
    setSaving(true);
    setError('');
    const payload = {
      organization_id: editingEmployee?.organization_id ?? organizationId,
      name: String(form.get('name') ?? '').trim(),
      phone: String(form.get('phone') ?? '').trim() || null,
      pay_type: String(form.get('pay_type') ?? 'hourly'),
      hourly_rate: Number(form.get('hourly_rate') ?? 0),
      active: String(form.get('active') ?? 'true') === 'true',
    };
    const result = editingEmployee
      ? await supabase.from('employees').update(payload).eq('id', editingEmployee.id)
      : await supabase.from('employees').insert(payload);
    if (result.error) {
      setError(result.error.message);
      setSaving(false);
      return;
    }
    formElement.reset();
    setShowForm(false);
    setEditingEmployee(null);
    setSaving(false);
    const { data, error: loadError } = await supabase
      .from('employees')
      .select('id, organization_id, name, phone, pay_type, hourly_rate, active')
      .eq('organization_id', targetOrganizationId)
      .order('name');
    if (loadError) setError(loadError.message);
    else setEmployees((data ?? []) as Employee[]);
  }

  async function deleteEmployee(employee: Employee) {
    if (!supabase || !window.confirm(`"${employee.name}" ажилтны бүртгэлийг устгах уу?`)) return;
    setSaving(true);
    setError('');
    const { count, error: assignmentsError } = await supabase
      .from('employee_assignments')
      .select('id', { count: 'exact', head: true })
      .eq('employee_id', employee.id);
    if (assignmentsError) {
      setError(assignmentsError.message);
      setSaving(false);
      return;
    }
    if ((count ?? 0) > 0) {
      setError('Энэ ажилтанд цалин/ажлын түүх байна. Устгахын оронд засах цонхноос идэвхгүй болгоно уу.');
      setSaving(false);
      return;
    }
    const { error: deleteError } = await supabase.from('employees').delete().eq('id', employee.id);
    if (deleteError) {
      setError(deleteError.message);
      setSaving(false);
      return;
    }
    const { data, error: loadError } = await supabase
      .from('employees')
      .select('id, organization_id, name, phone, pay_type, hourly_rate, active')
      .eq('organization_id', employee.organization_id)
      .order('name');
    if (loadError) setError(loadError.message);
    else setEmployees((data ?? []) as Employee[]);
    setSaving(false);
  }

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Ажил, цаг, цалин тооцоо</p><h1>Ажилтан</h1></div>
        <div className="header-actions">
          {organizations.length > 1 && (
            <select aria-label="Байгууллага сонгох" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} disabled={showForm}>
              {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
            </select>
          )}
          <button className="primary-button" onClick={() => { setEditingEmployee(null); setShowForm(true); }} disabled={!organizationId}>+ Ажилтан нэмэх</button>
        </div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {organizations.length === 0 && !loading && (
        <div className="empty-state wide-empty">Эхлээд <Link href="/organizations">байгууллага бүртгэнэ үү</Link>.</div>
      )}
      {showForm && (
        <form key={editingEmployee?.id ?? 'new-employee'} className="job-create-panel" onSubmit={saveEmployee}>
          <div className="panel-header"><div><p className="eyebrow">{editingEmployee ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p><h2>Ажилтны мэдээлэл</h2></div><button type="button" className="text-button" onClick={() => { setShowForm(false); setEditingEmployee(null); }}>Хаах</button></div>
          <div className="job-form-grid">
            <label>Нэр <span className="required">*</span><input name="name" required maxLength={200} defaultValue={editingEmployee?.name ?? ''} /></label>
            <label>Утас<input name="phone" maxLength={40} defaultValue={editingEmployee?.phone ?? ''} /></label>
            <label>Цалингийн төрөл<select name="pay_type" defaultValue={editingEmployee?.pay_type ?? 'hourly'}><option value="hourly">Цагаар</option><option value="fixed">Тогтмол</option><option value="project">Ажлаар</option></select></label>
            <label>Цагийн үнэлгээ<input name="hourly_rate" type="number" min="0" step="0.01" defaultValue={editingEmployee?.hourly_rate ?? '0'} required /></label>
            <label>Төлөв<select name="active" defaultValue={editingEmployee?.active === false ? 'false' : 'true'}><option value="true">Идэвхтэй</option><option value="false">Идэвхгүй</option></select></label>
          </div>
          <div className="job-form-actions"><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditingEmployee(null); }}>Цуцлах</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingEmployee ? 'Өөрчлөлт хадгалах' : 'Ажилтан бүртгэх'}</button></div>
        </form>
      )}
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Нийт {employees.length} ажилтан</p><h2>Ажилтны жагсаалт</h2></div>
        </div>
        <div className="table employee-table">
          <div className="table-row employee-head"><strong>Ажилтан</strong><strong>Төрөл</strong><strong>Төлөв</strong><strong>Утас</strong><strong>Цагийн үнэлгээ</strong><strong>Үйлдэл</strong></div>
          {loading ? (
            <div className="empty-state">Ажилтны мэдээлэл ачаалж байна…</div>
          ) : employees.length === 0 ? (
            <div className="empty-state">Одоохондоо ажилтан бүртгэгдээгүй байна.</div>
          ) : employees.map((employee) => (
            <div className="table-row" key={employee.id}>
              <div className="person"><div className="avatar">{employee.name.slice(0, 2)}</div><div><strong>{employee.name}</strong></div></div>
              <span className="status">{payTypeLabels[employee.pay_type]}</span>
              <span>{employee.active ? 'Идэвхтэй' : 'Идэвхгүй'}</span>
              <span>{employee.phone || '—'}</span>
              <strong>{Number(employee.hourly_rate).toLocaleString('mn-MN')}₮</strong>
              <div className="row-actions">
                <button className="secondary-button" onClick={() => { setOrganizationId(employee.organization_id); setEditingEmployee(employee); setShowForm(true); }} disabled={saving}>Засах</button>
                <button className="secondary-button" onClick={() => void deleteEmployee(employee)} disabled={saving}>Устгах</button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </Layout>
  );
}
