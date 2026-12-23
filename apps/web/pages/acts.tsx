import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';

type Job = {
  id: string;
  organization_id: string;
  display_id: string;
  name: string | null;
  work_description: string;
  revenue: number | string | null;
};
type Act = {
  id: string;
  job_id: string;
  act_number: string | null;
  act_date: string | null;
  status: string;
  description: string | null;
};

const actStatusLabels: Record<string, string> = {
  PENDING: 'Хүлээгдэж байна',
  APPROVED: 'Батлагдсан',
  NOT_REQUIRED: 'Шаардлагагүй',
};

export default function ActsPage() {
  const supabase = getSupabaseBrowserClient();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [jobId, setJobId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingAct, setEditingAct] = useState<Act | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    if (!supabase) {
      setError('Supabase тохиргоо хийгдээгүй байна.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const [{ data: jobRows, error: jobsError }, { data: actRows, error: actsError }] = await Promise.all([
      supabase.from('jobs').select('id, organization_id, display_id, name, work_description, revenue').order('work_date', { ascending: false }),
      supabase.from('job_acts').select('id, job_id, act_number, act_date, status, description').order('act_date', { ascending: false }),
    ]);
    if (jobsError || actsError) {
      setError(jobsError?.message ?? actsError?.message ?? 'Актын мэдээлэл уншиж чадсангүй.');
    } else {
      const jobRowsTyped = (jobRows ?? []) as Job[];
      setJobs(jobRowsTyped);
      setActs((actRows ?? []) as Act[]);
      setJobId((current) => current || jobRowsTyped[0]?.id || '');
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function createAct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !jobId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const job = jobs.find((item) => item.id === jobId);
    if (!job) {
      setError('Сонгосон ажил олдсонгүй.');
      return;
    }
    setSaving(true);
    setError('');
    const status = String(form.get('status'));
    const { error: saveError } = await supabase.from('job_acts').upsert({
      organization_id: job.organization_id,
      job_id: job.id,
      status,
      act_date: String(form.get('act_date') ?? '') || null,
      act_number: String(form.get('act_number') ?? '').trim() || null,
      description: String(form.get('description') ?? '').trim() || null,
    }, { onConflict: 'job_id' });
    if (saveError) {
      setError(saveError.message);
      setSaving(false);
      return;
    }
    const { error: statusError } = await supabase.from('jobs').update({ act_status: status }).eq('id', job.id);
    if (!statusError) {
      setShowForm(false);
      setEditingAct(null);
      formElement.reset();
    }
    setSaving(false);
    await load();
    if (statusError) setError(statusError.message);
  }

  function startCreateAct() {
    const availableJob = jobs.find((job) => !acts.some((act) => act.job_id === job.id));
    if (!availableJob) return;
    setJobId(availableJob.id);
    setEditingAct(null);
    setShowForm(true);
  }

  function startEditAct(act: Act) {
    setJobId(act.job_id);
    setEditingAct(act);
    setShowForm(true);
  }

  async function deleteAct(act: Act) {
    if (!supabase || !window.confirm('Энэ актыг устгах уу?')) return;
    setError('');
    const { error: deleteError } = await supabase.from('job_acts').delete().eq('id', act.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    const { error: statusError } = await supabase.from('jobs').update({ act_status: 'PENDING' }).eq('id', act.job_id);
    await load();
    if (statusError) setError(statusError.message);
  }

  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const formJobs = editingAct
    ? jobs.filter((job) => job.id === editingAct.job_id)
    : jobs.filter((job) => !acts.some((act) => act.job_id === job.id));

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Акт, гарын үсэг, Ибаримт</p><h1>Акт ба нэхэмжлэх</h1></div>
        <button className="primary-button" onClick={startCreateAct} disabled={formJobs.length === 0}>+ Акт үүсгэх</button>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {showForm && (
        <form key={editingAct?.id ?? 'new-act'} className="job-create-panel" onSubmit={createAct}>
          <div className="panel-header"><div><p className="eyebrow">{editingAct ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p><h2>Актын мэдээлэл</h2></div><button type="button" className="text-button" onClick={() => { setShowForm(false); setEditingAct(null); }}>Хаах</button></div>
          <div className="job-form-grid">
            <label>Ажил <span className="required">*</span><select value={jobId} onChange={(event) => setJobId(event.target.value)} disabled={Boolean(editingAct)} required>{formJobs.map((job) => <option value={job.id} key={job.id}>{job.display_id} · {job.name || job.work_description}</option>)}</select></label>
            <label>Төлөв<select name="status" defaultValue={editingAct?.status ?? 'PENDING'}><option value="PENDING">Хүлээгдэж байна</option><option value="APPROVED">Батлагдсан</option><option value="NOT_REQUIRED">Шаардлагагүй</option></select></label>
            <label>Огноо<input name="act_date" type="date" defaultValue={editingAct?.act_date ?? new Date().toISOString().slice(0, 10)} /></label>
            <label>Актын дугаар<input name="act_number" maxLength={100} defaultValue={editingAct?.act_number ?? ''} /></label>
            <label className="wide-field">Тайлбар<textarea name="description" rows={3} maxLength={1000} defaultValue={editingAct?.description ?? ''} /></label>
          </div>
          <div className="job-form-actions"><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditingAct(null); }}>Цуцлах</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingAct ? 'Өөрчлөлт хадгалах' : 'Акт бүртгэх'}</button></div>
        </form>
      )}
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">{acts.length} акт</p><h2>Актын жагсаалт</h2></div>
        </div>
        <div className="table">
          {loading ? (
            <div className="empty-state">Актын мэдээлэл ачаалж байна…</div>
          ) : acts.length === 0 ? (
            <div className="empty-state">Одоохондоо акт үүсгэгдээгүй байна.</div>
          ) : acts.map((act) => {
            const job = jobById.get(act.job_id);
            return (
              <div className="table-row act-row" key={act.id}>
                <div><strong>{job?.name || job?.work_description || 'Ажил'}</strong><small>{act.act_number || job?.display_id || ''} · {act.act_date || 'Огноо бүртгээгүй'}</small></div>
                <span className="status purple">{actStatusLabels[act.status] ?? act.status}</span>
                <strong>{job?.revenue === null || job?.revenue === undefined ? '—' : `${Number(job.revenue).toLocaleString('mn-MN')}₮`}</strong>
                <div className="row-actions">
                  <button className="secondary-button" onClick={() => startEditAct(act)}>Засах</button>
                  <button className="secondary-button" onClick={() => void deleteAct(act)}>Устгах</button>
                  {job && <Link className="secondary-button" href={`/projects/${job.id}`}>Харах</Link>}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </Layout>
  );
}
