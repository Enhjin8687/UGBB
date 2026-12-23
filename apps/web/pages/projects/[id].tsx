import { Layout } from '../../components/Layout';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';
import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';

type Job = {
  id: string;
  organization_id: string;
  display_id: string;
  location: string;
  work_date: string;
  work_description: string;
  name: string | null;
  revenue: number | string | null;
  execution_status: string;
  progress_percent: number | string;
  job_status: string;
  payment_status: string;
  final_calculation_status: string;
  act_status: string;
  invoice_status: string;
  receipt_status: string;
};

type Task = { id: string; task_type: string; status: string; transport_status: string | null; requires_return: boolean; description: string | null };
type Employee = { id: string; name: string };
type Worker = { id: string; employee_name: string; role_description: string | null; work_date: string; worked_hours: number | string | null; hourly_rate: number | string | null; daily_rate: number | string | null; fixed_amount: number | string | null; calculation_type: string; total_pay: number | string | null };
type Material = { id: string; name: string; unit_price: number | string; quantity: number | string; total_cost: number | string; status: string };
type Payment = { id: string; payment_date: string; amount: number | string; transaction_reference: string | null; description: string | null };
type DocumentRow = { id: string; status: string; date: string | null; number: string | null; amount: number | string | null; description: string | null };
type HistoryRow = { id: string; from_status: string | null; to_status: string; reason: string | null; created_at: string };

const taskLabels: Record<string, string> = {
  PRODUCTION: 'Үйлдвэрлэл',
  REPAIR: 'Засвар',
  TRANSPORT: 'Зөөвөрлөлт',
  INSTALLATION: 'Угсралт',
  ELECTRICAL: 'Цахилгааны холболт',
};
const statusLabels: Record<string, string> = {
  NOT_STARTED: 'Эхлээгүй',
  IN_PROGRESS: 'Хийгдэж байна',
  COMPLETED: 'Дууссан',
  PENDING: 'Хүлээгдэж байна',
  DELIVERED: 'Хүргэлт хийгдсэн',
  RETURNED: 'Буцаалт хийгдсэн',
};

function money(value: number | string | null) {
  if (value === null || value === undefined) return 'Тодорхойгүй';
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toLocaleString('mn-MN')}₮` : 'Тодорхойгүй';
}

export default function JobDetailPage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const jobId = typeof router.query.id === 'string' ? router.query.id : '';
  const [job, setJob] = useState<Job | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [act, setAct] = useState<DocumentRow | null>(null);
  const [invoice, setInvoice] = useState<DocumentRow | null>(null);
  const [receipt, setReceipt] = useState<DocumentRow | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [tab, setTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    if (!supabase || !jobId) return;
    setLoading(true);
    setError('');
    const [jobResult, taskResult, workerResult, materialResult, paymentResult, employeeResult, summaryResult, historyResult] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', jobId).maybeSingle(),
      supabase.from('job_tasks').select('*').eq('job_id', jobId).order('task_type'),
      supabase.from('job_workers').select('*').eq('job_id', jobId).order('work_date'),
      supabase.from('job_materials').select('*').eq('job_id', jobId).order('created_at'),
      supabase.from('job_payments').select('*').eq('job_id', jobId).order('payment_date'),
      supabase.from('employees').select('id, name').eq('organization_id', (await supabase.from('jobs').select('organization_id').eq('id', jobId).maybeSingle()).data?.organization_id).eq('active', true).order('name'),
      supabase.rpc('job_financial_summary', { p_job_id: jobId }),
      supabase.from('job_status_history').select('*').eq('job_id', jobId).order('created_at', { ascending: false }),
    ]);
    if (jobResult.error) setError(jobResult.error.message);
    else setJob(jobResult.data as Job);
    setTasks((taskResult.data ?? []) as Task[]);
    setWorkers((workerResult.data ?? []) as Worker[]);
    setMaterials((materialResult.data ?? []) as Material[]);
    setPayments((paymentResult.data ?? []) as Payment[]);
    setEmployees((employeeResult.data ?? []) as Employee[]);
    if (summaryResult.data && Array.isArray(summaryResult.data) && summaryResult.data[0]) setSummary(summaryResult.data[0]);
    setHistory((historyResult.data ?? []) as HistoryRow[]);

    const [actResult, invoiceResult, receiptResult] = await Promise.all([
      supabase.from('job_acts').select('*').eq('job_id', jobId).maybeSingle(),
      supabase.from('job_invoices').select('*').eq('job_id', jobId).maybeSingle(),
      supabase.from('job_receipts').select('*').eq('job_id', jobId).maybeSingle(),
    ]);
    setAct(actResult.data ? { id: actResult.data.id, status: actResult.data.status, date: actResult.data.act_date, number: actResult.data.act_number, amount: null, description: actResult.data.description } : null);
    setInvoice(invoiceResult.data ? { id: invoiceResult.data.id, status: invoiceResult.data.status, date: invoiceResult.data.invoice_date, number: invoiceResult.data.invoice_number, amount: invoiceResult.data.amount, description: invoiceResult.data.description } : null);
    setReceipt(receiptResult.data ? { id: receiptResult.data.id, status: receiptResult.data.status, date: receiptResult.data.receipt_date, number: receiptResult.data.receipt_number, amount: receiptResult.data.amount, description: receiptResult.data.description } : null);
    setLoading(false);
  }

  useEffect(() => { if (jobId) void load(); }, [jobId]);

  async function updateTask(task: Task, nextStatus: string) {
    if (!supabase) return;
    setSaving(true);
    const transportStatus = task.task_type === 'TRANSPORT'
      ? nextStatus === 'COMPLETED'
        ? (task.requires_return ? 'RETURNED' : 'DELIVERED')
        : task.transport_status
      : task.transport_status;
    const { error: updateError } = await supabase.from('job_tasks').update({ status: nextStatus, transport_status: transportStatus }).eq('id', task.id);
    setSaving(false);
    if (updateError) setError(updateError.message);
    else await load();
  }

  async function addWorker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    const employeeId = String(form.get('employee_id') ?? '');
    const employeeName = employees.find((employee) => employee.id === employeeId)?.name || String(form.get('employee_name') ?? '').trim();
    if (!employeeName) {
      setError('Ажилтны нэр шаардлагатай.');
      setSaving(false);
      return;
    }
    const calculationType = String(form.get('calculation_type'));
    const payload: Record<string, unknown> = {
      organization_id: job.organization_id,
      job_id: job.id,
      employee_id: employeeId || null,
      employee_name: employeeName,
      role_description: String(form.get('role_description') ?? '').trim() || null,
      work_date: String(form.get('work_date')),
      calculation_type: calculationType,
      worked_hours: calculationType === 'HOURLY' ? Number(form.get('worked_hours')) : null,
      hourly_rate: calculationType === 'HOURLY' ? Number(form.get('hourly_rate')) : null,
      daily_rate: calculationType === 'DAILY' ? Number(form.get('daily_rate')) : null,
      fixed_amount: calculationType === 'FIXED' ? Number(form.get('fixed_amount')) : null,
      description: String(form.get('description') ?? '').trim() || null,
    };
    const { error: insertError } = await supabase.from('job_workers').insert(payload);
    setSaving(false);
    if (insertError) setError(insertError.message);
    else { formElement.reset(); await load(); }
  }

  async function addMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    const { error: insertError } = await supabase.from('job_materials').insert({
      organization_id: job.organization_id,
      job_id: job.id,
      name: String(form.get('name') ?? '').trim(),
      unit_price: Number(form.get('unit_price')),
      quantity: Number(form.get('quantity')),
      status: String(form.get('status') ?? 'NOT_STARTED'),
    });
    setSaving(false);
    if (insertError) setError(insertError.message);
    else { formElement.reset(); await load(); }
  }

  async function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    const { error: insertError } = await supabase.from('job_payments').insert({
      organization_id: job.organization_id,
      job_id: job.id,
      payment_date: String(form.get('payment_date')),
      amount: Number(form.get('amount')),
      transaction_reference: String(form.get('transaction_reference') ?? '').trim() || null,
      description: String(form.get('description') ?? '').trim() || null,
    });
    setSaving(false);
    if (insertError) setError(insertError.message);
    else { formElement.reset(); await load(); }
  }

  async function saveDocument(type: 'act' | 'invoice' | 'receipt', event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    const status = String(form.get('status'));
    if (type === 'act') {
      const existing = act?.id;
      const payload = {
        organization_id: job.organization_id,
        job_id: job.id,
        status,
        act_date: String(form.get('document_date') ?? '') || null,
        act_number: String(form.get('document_number') ?? '').trim() || null,
        description: String(form.get('description') ?? '').trim() || null,
      };
      const result = existing
        ? await supabase.from('job_acts').update(payload).eq('id', existing)
        : await supabase.from('job_acts').insert(payload);
      if (!result.error) await supabase.from('jobs').update({ act_status: status }).eq('id', job.id);
      if (result.error) setError(result.error.message);
    } else if (type === 'invoice') {
      const existing = invoice?.id;
      const payload = {
        organization_id: job.organization_id,
        job_id: job.id,
        status,
        invoice_date: String(form.get('document_date') ?? '') || null,
        invoice_number: String(form.get('document_number') ?? '').trim() || null,
        amount: form.get('amount') ? Number(form.get('amount')) : null,
        description: String(form.get('description') ?? '').trim() || null,
      };
      const result = existing
        ? await supabase.from('job_invoices').update(payload).eq('id', existing)
        : await supabase.from('job_invoices').insert(payload);
      if (!result.error) await supabase.from('jobs').update({ invoice_status: status }).eq('id', job.id);
      if (result.error) setError(result.error.message);
    } else {
      const existing = receipt?.id;
      const payload = {
        organization_id: job.organization_id,
        job_id: job.id,
        status,
        receipt_date: String(form.get('document_date') ?? '') || null,
        receipt_number: String(form.get('document_number') ?? '').trim() || null,
        amount: form.get('amount') ? Number(form.get('amount')) : null,
        description: String(form.get('description') ?? '').trim() || null,
      };
      const result = existing
        ? await supabase.from('job_receipts').update(payload).eq('id', existing)
        : await supabase.from('job_receipts').insert(payload);
      if (!result.error) await supabase.from('jobs').update({ receipt_status: status }).eq('id', job.id);
      if (result.error) setError(result.error.message);
    }
    setSaving(false);
    await load();
  }

  async function approveFinalCalculation() {
    if (!supabase || !job) return;
    if (job.revenue === null) {
      setError('Нийт үнийн дүн тодорхойгүй учраас эцсийн тооцоо батлах боломжгүй.');
      return;
    }
    setSaving(true);
    const { error: updateError } = await supabase.from('job_calculations').update({
      revenue: job.revenue,
      actual_cost: summary?.actual_cost ?? 0,
      profit: summary?.profit ?? null,
      status: 'APPROVED',
      approved_at: new Date().toISOString(),
    }).eq('job_id', job.id);
    if (!updateError) {
      await supabase.from('jobs').update({ final_calculation_status: 'APPROVED' }).eq('id', job.id);
    }
    setSaving(false);
    if (updateError) setError(updateError.message);
    else await load();
  }

  async function closeJob() {
    if (!supabase) return;
    setSaving(true);
    const { error: rpcError } = await supabase.rpc('close_job', { p_job_id: jobId });
    setSaving(false);
    if (rpcError) setError(rpcError.message);
    else await load();
  }

  async function reopenJob(reason: string) {
    if (!supabase) return;
    setSaving(true);
    const { error: rpcError } = await supabase.rpc('reopen_job', { p_job_id: jobId, p_reason: reason });
    setSaving(false);
    if (rpcError) setError(rpcError.message);
    else await load();
  }

  if (!jobId) return <Layout><div className="empty-state">Ажлын ID олдоогүй байна.</div></Layout>;
  if (loading) return <Layout><div className="empty-state">Ажилын мэдээлэл ачаалж байна…</div></Layout>;
  if (!job) return <Layout><div className="empty-state">{error || 'Ажил олдсонгүй.'}</div></Layout>;

  const progress = Number(job.progress_percent) || 0;
  return (
    <Layout>
      <section className="job-detail-heading">
        <div><p className="eyebrow">{job.display_id}</p><h1>{job.name || job.work_description}</h1><p>{job.location} · {job.work_date}</p></div>
        <div className="job-detail-badges"><span className="status purple">{job.job_status}</span><span className={`status ${job.execution_status === 'COMPLETED' ? '' : 'orange'}`}>{statusLabels[job.execution_status] ?? job.execution_status}</span></div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="stat-grid job-summary">
        <article className="stat-card"><span>Нийт үнийн дүн</span><strong>{money(job.revenue)}</strong></article>
        <article className="stat-card"><span>Бодит зардал</span><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></article>
        <article className="stat-card"><span>Ашиг</span><strong>{summary ? money(summary.profit) : 'Тодорхойгүй'}</strong></article>
        <article className="stat-card"><span>Үлдэгдэл</span><strong>{summary ? money(summary.remaining_balance) : 'Тодорхойгүй'}</strong></article>
      </section>
      <div className="job-detail-actions">
        {job.job_status === 'CLOSED' ? (
          <form onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void reopenJob(String(form.get('reason') ?? '')); }}>
            <input name="reason" required placeholder="Дахин нээх шалтгаан" />
            <button className="secondary-button" type="submit" disabled={saving}>Ажил дахин нээх</button>
          </form>
        ) : (
          <button className="primary-button" type="button" onClick={() => void closeJob()} disabled={saving}>Ажил хаах</button>
        )}
      </div>
      <div className="progress-tracker" aria-label={`Гүйцэтгэл ${progress}%`}>
        <div><span style={{ width: `${progress}%` }} /></div><strong>{progress.toFixed(0)}%</strong>
      </div>
      <nav className="detail-tabs" aria-label="Ажлын дэлгэрэнгүй">
        {[
          ['general','Ерөнхий'], ['execution','Гүйцэтгэл'], ['workers','Ажилласан хүмүүс'],
          ['finance','Үнийн тооцоо'], ['documents','Акт / Нэхэмжлэх / Баримт'],
          ['payments','Төлбөр'], ['history','Өөрчлөлтийн түүх'],
        ].map(([key,label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}
      </nav>

      {tab === 'general' && (
        <section className="panel detail-panel">
          <div className="detail-grid">
            <div><small>Ажлын ID</small><strong>{job.display_id}</strong></div>
            <div><small>Хаана</small><strong>{job.location}</strong></div>
            <div><small>Огноо</small><strong>{job.work_date}</strong></div>
            <div><small>Юу хийх</small><strong>{job.work_description}</strong></div>
            <div><small>Нэгдсэн төлөв</small><strong>{job.job_status}</strong></div>
            <div><small>Төлбөрийн төлөв</small><strong>{job.payment_status}</strong></div>
          </div>
        </section>
      )}
      {tab === 'execution' && (
        <section className="panel detail-panel">
          {tasks.length === 0 ? <div className="empty-state">Дэд ажил сонгоогүй байна. Ажил эхлэхэд тасалбар үүсээгүй.</div> : tasks.map((task) => (
            <div className="task-row" key={task.id}>
              <div><strong>{taskLabels[task.task_type] ?? task.task_type}</strong>{task.description && <small>{task.description}</small>}</div>
              {task.task_type === 'TRANSPORT' && <span>{task.transport_status ? statusLabels[task.transport_status] : 'PENDING'}</span>}
              <select value={task.status} disabled={saving} onChange={(event) => void updateTask(task, event.target.value)}>
                <option value="NOT_STARTED">Эхлээгүй</option><option value="IN_PROGRESS">Хийгдэж байна</option><option value="COMPLETED">Дууссан</option>
              </select>
            </div>
          ))}
        </section>
      )}
      {tab === 'workers' && (
        <section className="panel detail-panel">
          <form className="job-form-grid worker-form" onSubmit={addWorker}>
            <label>Ажилтан<select name="employee_id"><option value="">Түр ажилтан</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}</select></label>
            <label>Шинэ ажилтны нэр<input name="employee_name" /></label>
            <label>Гүйцэтгэсэн үүрэг<input name="role_description" /></label>
            <label>Ажилласан огноо<input name="work_date" type="date" required defaultValue={job.work_date} /></label>
            <label>Тооцооны төрөл<select name="calculation_type" defaultValue="HOURLY"><option value="HOURLY">Цагийн үнэлгээ</option><option value="DAILY">Өдрийн</option><option value="FIXED">Тохиролцсон нийт</option></select></label>
            <label>Ажилласан цаг<input name="worked_hours" type="number" min="0" step="0.25" /></label>
            <label>Цагийн үнэлгээ<input name="hourly_rate" type="number" min="0" step="0.01" /></label>
            <label>Өдрийн үнэлгээ<input name="daily_rate" type="number" min="0" step="0.01" /></label>
            <label>Тогтмол дүн<input name="fixed_amount" type="number" min="0" step="0.01" /></label>
            <label className="wide-field">Тайлбар<input name="description" /></label>
            <button className="primary-button" type="submit" disabled={saving}>Ажилтан нэмэх</button>
          </form>
          {workers.length === 0 ? <div className="empty-state">Ажилласан хүн бүртгээгүй байна.</div> : workers.map((worker) => (
            <div className="task-row" key={worker.id}><div><strong>{worker.employee_name}</strong><small>{worker.role_description || 'Үүрэг бүртгэгдээгүй'} · {worker.work_date}</small></div><span>{money(worker.total_pay)}</span></div>
          ))}
        </section>
      )}
      {tab === 'finance' && (
        <section className="panel detail-panel">
          <div className="detail-grid">
            <div><small>Материалын зардал</small><strong>{summary ? money(summary.material_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Ажиллах хүч</small><strong>{summary ? money(summary.labor_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Тээвэр</small><strong>{summary ? money(summary.transport_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Бусад</small><strong>{summary ? money(summary.other_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Бодит зардал</small><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Эцсийн тооцоо</small><strong>{job.final_calculation_status}</strong></div>
          </div>
          <form className="job-form-grid worker-form" onSubmit={addMaterial}>
            <label>Материалын нэр<input name="name" required /></label>
            <label>Нэгж үнэ<input name="unit_price" type="number" min="0" step="0.01" required /></label>
            <label>Тоо хэмжээ<input name="quantity" type="number" min="0" step="0.001" required /></label>
            <label>Төлөв<select name="status"><option value="NOT_STARTED">Эхлээгүй</option><option value="IN_PROGRESS">Хийгдэж байна</option><option value="COMPLETED">Дууссан</option></select></label>
            <button className="primary-button" type="submit" disabled={saving}>Материал нэмэх</button>
          </form>
          {materials.length === 0 ? <div className="empty-state">Материалын бүртгэл алга байна.</div> : materials.map((material) => (
            <div className="task-row" key={material.id}><div><strong>{material.name}</strong><small>{money(material.unit_price)} × {material.quantity}</small></div><span>{statusLabels[material.status] ?? material.status}</span><strong>{money(material.total_cost)}</strong></div>
          ))}
          <button className="primary-button" type="button" onClick={() => void approveFinalCalculation()} disabled={saving || job.final_calculation_status === 'APPROVED'}>Эцсийн тооцоо батлах</button>
        </section>
      )}
      {tab === 'documents' && (
        <section className="panel detail-panel">
          {([
            ['act', 'Акт', act, ['PENDING','APPROVED','NOT_REQUIRED']],
            ['invoice', 'Нэхэмжлэх', invoice, ['NOT_SENT','SENT','NOT_REQUIRED']],
            ['receipt', 'Баримт', receipt, ['NOT_REGISTERED','REGISTERED','NOT_REQUIRED']],
          ] as const).map(([type, label, row, statuses]) => (
            <form className="document-form" key={type} onSubmit={(event) => void saveDocument(type, event)}>
              <h2>{label}</h2>
              <div className="job-form-grid">
                <label>Төлөв<select name="status" defaultValue={row?.status ?? statuses[0]}>{statuses.map((status) => <option value={status} key={status}>{status}</option>)}</select></label>
                <label>Огноо<input name="document_date" type="date" defaultValue={row?.date ?? ''} /></label>
                <label>{label === 'Акт' ? 'Актын дугаар' : label === 'Нэхэмжлэх' ? 'Нэхэмжлэхийн дугаар' : 'Баримтын дугаар'}<input name="document_number" defaultValue={row?.number ?? ''} /></label>
                {type !== 'act' && <label>Дүн<input name="amount" type="number" min="0" step="0.01" defaultValue={row?.amount ?? ''} /></label>}
                <label className="wide-field">Тайлбар<textarea name="description" rows={2} defaultValue={row?.description ?? ''} /></label>
              </div>
              <button className="primary-button" type="submit" disabled={saving}>Хадгалах</button>
            </form>
          ))}
        </section>
      )}
      {tab === 'payments' && (
        <section className="panel detail-panel">
          <form className="job-form-grid worker-form" onSubmit={addPayment}>
            <label>Огноо<input name="payment_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
            <label>Төлсөн дүн<input name="amount" type="number" min="0" step="0.01" required /></label>
            <label>Гүйлгээний дугаар<input name="transaction_reference" /></label>
            <label className="wide-field">Тайлбар<input name="description" /></label>
            <button className="primary-button" type="submit" disabled={saving || job.revenue === null}>Төлбөр нэмэх</button>
          </form>
          {payments.length === 0 ? <div className="empty-state">Төлбөрийн бүртгэл алга байна.</div> : payments.map((payment) => (
            <div className="task-row" key={payment.id}><div><strong>{money(payment.amount)}</strong><small>{payment.payment_date} · {payment.transaction_reference || 'Гүйлгээний дугааргүй'}</small></div><span>{payment.description || ''}</span></div>
          ))}
        </section>
      )}
      {tab === 'history' && (
        <section className="panel detail-panel">
          {history.length === 0 ? <div className="empty-state">Өөрчлөлтийн түүх алга байна.</div> : history.map((row) => (
            <div className="task-row" key={row.id}>
              <div><strong>{row.from_status ?? 'Анхны'} → {row.to_status}</strong>{row.reason && <small>Шалтгаан: {row.reason}</small>}</div>
              <span>{new Date(row.created_at).toLocaleString('mn-MN')}</span>
            </div>
          ))}
        </section>
      )}
    </Layout>
  );
}
