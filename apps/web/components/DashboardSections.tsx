import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  buildAttentionItems,
  formatMoney,
  getCurrentStage,
  getDashboardMetrics,
  getDashboardStages,
  getJobName,
  getNextAction,
  type AttentionItem,
  type DashboardJob,
  type JobFilter,
} from '../lib/dashboard';

const stageOrder = ['Бүртгэл', 'Төсөв', 'Баталгаажуулалт', 'Гүйцэтгэл', 'Санхүүжилт', 'Тооцоо', 'Акт', 'Нэхэмжлэх', 'Баримт', 'Төлбөр', 'Хаалт'];

function JobLink({ job, children, tab }: { job: DashboardJob; children: ReactNode; tab?: string }) {
  const query = tab ? `?tab=${tab}` : '';
  return <Link href={`/projects/${job.id}${query}`}>{children}</Link>;
}

export function DashboardHeader({ canCreateJob }: { canCreateJob: boolean }) {
  return (
    <header className="dashboard-heading">
      <div>
        <h1>Ажлын хяналт</h1>
        <p>Ажил, төлбөр, гүйцэтгэлийн нэгдсэн хяналт</p>
      </div>
      {canCreateJob && <Link className="primary-button dashboard-new-job" href="/projects?new=1">＋ Шинэ ажил</Link>}
    </header>
  );
}

export function DashboardKPICards({
  jobs,
  financeAllowed,
  onSelect,
}: {
  jobs: DashboardJob[];
  financeAllowed: boolean;
  onSelect: (filter: JobFilter) => void;
}) {
  const metrics = getDashboardMetrics(jobs);
  const waitingPayment = financeAllowed ? metrics.waitingPayment : null;
  const receivable = financeAllowed ? metrics.receivable : null;

  const cards: { filter: JobFilter; label: string; value: string; caption: string; icon: string; tone: string; disabled?: boolean }[] = [
    { filter: 'execution', label: 'Гүйцэтгэж буй', value: String(metrics.running), caption: 'Эхэлсэн, дуусаагүй ажил', icon: '↗', tone: 'blue' },
    { filter: 'act', label: 'Акт хүлээж буй', value: String(metrics.waitingActs), caption: 'Гүйцэтгэл дууссан, акт батлаагүй', icon: '▤', tone: 'orange' },
    { filter: 'payment', label: 'Төлбөр хүлээж буй', value: waitingPayment === null ? '—' : String(waitingPayment), caption: financeAllowed ? waitingPayment === null ? 'Батлагдсан дүн бүртгэгдээгүй' : 'Төлбөрийн шатанд үлдэгдэлтэй' : 'Санхүүгийн эрх шаардлагатай', icon: '₮', tone: 'green', disabled: !financeAllowed },
    { filter: 'balance', label: 'Үлдэгдэл төлбөр', value: receivable === null ? 'Дүн тодорхойгүй' : formatMoney(receivable), caption: financeAllowed ? 'Батлагдсан тооцооны авлага' : 'Санхүүгийн эрх шаардлагатай', icon: '◉', tone: 'navy', disabled: !financeAllowed },
  ];

  return (
    <section className="dashboard-kpis" aria-label="Үндсэн үзүүлэлт">
      {cards.map((card) => (
        <button key={card.label} className="dashboard-kpi" type="button" onClick={() => onSelect(card.filter)} disabled={card.disabled}>
          <span className={`kpi-icon ${card.tone}`} aria-hidden="true">{card.icon}</span>
          <span className="kpi-label">{card.label}</span>
          <strong>{card.value}</strong>
          <small>{card.caption}</small>
        </button>
      ))}
    </section>
  );
}

function AttentionCard({ item }: { item: AttentionItem }) {
  return (
    <article className={`attention-card ${item.kind}`}>
      <div className="attention-card-main">
        <span className={`attention-marker ${item.kind}`} aria-hidden="true">!</span>
        <div className="attention-content">
          <strong className="attention-title">{item.title}</strong>
          <JobLink job={item.job}>
            <span className="attention-job-id">{item.job.display_id}</span>
            <span className="attention-job-name">{getJobName(item.job)}</span>
          </JobLink>
          <span className="attention-detail">{item.detail}</span>
          {item.otherIssueCount > 0 && <span className="attention-more">+{item.otherIssueCount} асуудал</span>}
        </div>
      </div>
      <JobLink job={item.job} tab={item.tab}>
        <span className="attention-action">{item.action} <span aria-hidden="true">→</span></span>
      </JobLink>
    </article>
  );
}

export function AttentionJobs({ jobs, today }: { jobs: DashboardJob[]; today: string }) {
  const [showAll, setShowAll] = useState(false);
  const items = buildAttentionItems(jobs, today);
  return (
    <section className="dashboard-panel attention-panel" aria-labelledby="attention-heading">
      <div className="dashboard-section-heading">
        <div><p className="eyebrow">Шуурхай арга хэмжээ</p><h2 id="attention-heading">Анхаарах ажлууд</h2></div>
        <span className="section-count">{items.length} ажил</span>
      </div>
      {items.length === 0
        ? <p className="dashboard-inline-empty">Одоогоор анхаарах ажил алга.</p>
        : <div className={`attention-grid ${showAll ? 'expanded' : ''}`}>{(showAll ? items : items.slice(0, 4)).map((item) => <AttentionCard key={item.job.id} item={item} />)}</div>}
      {items.length > 4 ? (
        <button className="dashboard-see-all" type="button" onClick={() => setShowAll((current) => !current)}>
          {showAll ? 'Хураах' : 'Бүгдийг харах'} <span aria-hidden="true">{showAll ? '↑' : '→'}</span>
        </button>
      ) : items.length > 2 && (
        <button className="dashboard-see-all mobile-attention-toggle" type="button" onClick={() => setShowAll((current) => !current)}>
          {showAll ? 'Хураах' : 'Бүгдийг харах'} <span aria-hidden="true">{showAll ? '↑' : '→'}</span>
        </button>
      )}
      {jobs.some((job) => job.work_date < today && job.execution_status !== 'COMPLETED') && (
        <p className="dashboard-note">Огнооны сануулга нь бүртгэлтэй ажлын огноонд тулгуурлана. Тусдаа хугацааны эцсийн огноо бүртгэлийн санд байхгүй.</p>
      )}
    </section>
  );
}

export function JobProgressTable({
  jobs,
  selectedJobId,
  today,
  onSelect,
}: {
  jobs: DashboardJob[];
  selectedJobId: string | null;
  today: string;
  onSelect: (jobId: string) => void;
}) {
  return (
    <>
      <div className="job-progress-table-wrap">
        <table className="job-progress-table">
          <thead><tr>
            <th>Ажлын ID</th><th>Ажлын нэр</th><th>Одоогийн үе шат</th>
            <th>Дараагийн үйлдэл</th><th>Ажилтны тоо</th><th>Үлдэгдэл төлбөр</th>
          </tr></thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className={selectedJobId === job.id ? 'selected' : ''} onClick={() => onSelect(job.id)}>
                <td><JobLink job={job}>{job.display_id}</JobLink></td>
                <td><JobLink job={job}><strong>{getJobName(job)}</strong><small>{job.location}</small></JobLink></td>
                <td><span className={`stage-pill ${job.job_status === 'CLOSED' ? 'closed' : job.execution_status === 'IN_PROGRESS' ? 'running' : ''}`}>{getCurrentStage(job)}</span></td>
                <td>{getNextAction(job, today)}</td>
                <td>{job.worker_count === null ? '—' : job.worker_count}</td>
                <td>{job.finance_visible ? formatMoney(job.balance) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mobile-job-cards">
        {jobs.map((job) => (
          <button key={job.id} type="button" className={`mobile-job-card ${selectedJobId === job.id ? 'selected' : ''}`} onClick={() => onSelect(job.id)}>
            <span className="mobile-job-card-top"><strong>{getJobName(job)}</strong><span>{job.display_id}</span></span>
            <span className="mobile-job-location">{job.location}</span>
            <span className="mobile-job-meta"><span>{getCurrentStage(job)}</span><span>{getNextAction(job, today)}</span></span>
            <span className="mobile-job-balance">{job.finance_visible ? formatMoney(job.balance) : 'Санхүүгийн мэдээлэл нууцлагдсан'}</span>
          </button>
        ))}
      </div>
    </>
  );
}

const stageDescriptions: Record<string, string> = {
  done: 'Дууссан',
  focus: 'Одоо анхаарах',
  pending: 'Хүлээгдэж байгаа',
  'not-required': 'Шаардлагагүй',
  delayed: 'Хугацаа өнгөрсөн',
};

export function JobProgressTracker({
  job,
  today,
}: {
  job: DashboardJob;
  today: string;
}) {
  const progressStages = getDashboardStages(job, today);
  return (
    <section className="dashboard-panel tracker-panel" aria-labelledby="tracker-heading">
      <div className="dashboard-section-heading tracker-header">
        <div><p className="eyebrow">Ажлын дэлгэрэнгүй</p><h2 id="tracker-heading">{getJobName(job)}</h2></div>
        <JobLink job={job}><span className="tracker-open-link">{job.display_id} <span aria-hidden="true">↗</span></span></JobLink>
      </div>
      <div className="tracker-meta"><span>{job.location}</span><span>{job.work_date}</span><span>{getCurrentStage(job)}</span></div>
      <div className="tracker-stages" role="list" aria-label="Ажлын үе шатууд">
        {progressStages.map((stage, index) => (
          <div className={`tracker-stage ${stage.status}`} role="listitem" key={stage.label} title={`${stageDescriptions[stage.status]}: ${stage.detail}`}>
            <span className="tracker-stage-icon" aria-hidden="true">{stage.status === 'done' ? '✓' : stage.status === 'delayed' ? '!' : stage.status === 'focus' ? '●' : stage.status === 'not-required' ? '–' : '○'}</span>
            <span className="tracker-stage-label">{stageOrder[index]}</span>
            <span className="tracker-stage-state">{stageDescriptions[stage.status]}</span>
          </div>
        ))}
      </div>
      <JobFinancialSummary job={job} />
    </section>
  );
}

export function JobFinancialSummary({ job }: { job: DashboardJob }) {
  if (!job.finance_visible) {
    return <p className="finance-restricted" role="note">Санхүүгийн мэдээллийг таны эрхийн хүрээнд харуулах боломжгүй.</p>;
  }
  return (
    <div className="job-financial-summary">
      <div><small>Нийт үнийн дүн</small><strong>{formatMoney(job.revenue)}</strong></div>
      <div><small>Төлсөн дүн</small><strong>{formatMoney(job.total_paid)}</strong></div>
      <div><small>Үлдэгдэл</small><strong>{formatMoney(job.balance)}</strong></div>
      <div><small>Төлбөрийн төлөв</small><strong>{job.revenue === null ? 'Үнийн дүн бүртгээгүй' : paymentLabel(job.payment_status)}</strong></div>
    </div>
  );
}

function paymentLabel(status: DashboardJob['payment_status']) {
  if (status === 'PAID') return 'Бүрэн төлөгдсөн';
  if (status === 'PARTIALLY_PAID') return 'Хэсэгчлэн төлөгдсөн';
  return 'Төлбөр хүлээж байна';
}

export function DashboardEmptyState({
  canCreateJob,
  restricted,
}: {
  canCreateJob: boolean;
  restricted: boolean;
}) {
  return (
    <section className="dashboard-empty">
      <span className="dashboard-empty-icon" aria-hidden="true">＋</span>
      <h2>{restricted ? 'Таны эрхээр харах ажил бүртгэгдээгүй байна' : 'Одоогоор ажил бүртгэгдээгүй байна'}</h2>
      <p>Эхний ажлаа бүртгэснээр явц болон төлбөрийн мэдээлэл энд харагдана.</p>
      {canCreateJob && <Link className="primary-button" href="/projects?new=1">＋ Эхний ажил бүртгэх</Link>}
    </section>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton" aria-label="Dashboard ачаалж байна" aria-busy="true">
      <div className="skeleton-kpis">{[1, 2, 3, 4].map((item) => <div key={item} />)}</div>
      <div className="skeleton-panel" />
      <div className="skeleton-panel" />
    </div>
  );
}

export function DashboardRetry({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="dashboard-error" role="alert">
      <strong>Мэдээлэл ачаалж чадсангүй</strong>
      <p>Холболтоо шалгаад дахин оролдоно уу.</p>
      <button className="secondary-button" type="button" onClick={onRetry}>Дахин оролдох</button>
    </section>
  );
}

export function JobSearchControls({
  search,
  onSearch,
  filter,
  onFilter,
}: {
  search: string;
  onSearch: (value: string) => void;
  filter: JobFilter;
  onFilter: (filter: JobFilter) => void;
}) {
  const filters: [JobFilter, string][] = [['all', 'Бүгд'], ['active', 'Идэвхтэй'], ['closed', 'Хаагдсан']];
  const appliedFilter = filter === 'execution'
    ? 'Гүйцэтгэж буй'
    : filter === 'act' ? 'Акт хүлээж буй'
      : filter === 'payment' ? 'Төлбөр хүлээж буй'
        : filter === 'balance' ? 'Үлдэгдэл төлбөр' : null;
  return (
    <div className="job-search-controls">
      <div className="job-list-filters" role="group" aria-label="Ажлын шүүлтүүр">
        {filters.map(([value, label]) => <button key={value} type="button" className={filter === value ? 'active' : ''} onClick={() => onFilter(value)}>{label}</button>)}
        {appliedFilter && <button type="button" className="job-filter-applied" onClick={() => onFilter('all')}>{appliedFilter} ×</button>}
      </div>
      <input className="dashboard-search" type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Ажил хайх" aria-label="Ажил ID, нэр, байршлаар хайх" />
    </div>
  );
}

