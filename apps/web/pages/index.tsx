import { useCallback, useEffect, useMemo, useState } from 'react';
import { Layout } from '../components/Layout';
import {
  AttentionJobs,
  DashboardEmptyState,
  DashboardHeader,
  DashboardKPICards,
  DashboardRetry,
  DashboardSkeleton,
  JobProgressTable,
  JobProgressTracker,
  JobSearchControls,
} from '../components/DashboardSections';
import {
  buildAttentionItems,
  getJobName,
  matchesJobFilter,
  type DashboardJob,
  type JobFilter,
} from '../lib/dashboard';
import { useAuth } from '../lib/auth/AuthProvider';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';

type Membership = { organization_id: string; role: string };
type PaymentRow = { job_id: string; amount: number | string };
type WorkerRow = { job_id: string };
type FundingRequestRow = { job_id: string; status: string; settlement_status: string };
type RawJob = Omit<DashboardJob, 'total_paid' | 'balance' | 'worker_count' | 'finance_visible' | 'funding_request_count' | 'funding_pending_count' | 'funding_settlement_open_count'>;

const PAGE_SIZE = 10;
const LOAD_BATCH_SIZE = 500;
const RELATED_JOB_BATCH_SIZE = 100;

function localDateString() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function chunks<T>(values: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

async function loadPayments(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  jobIds: string[],
) {
  const rows: PaymentRow[] = [];
  for (const jobIdBatch of chunks(jobIds, RELATED_JOB_BATCH_SIZE)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('job_payments')
        .select('job_id, amount')
        .in('job_id', jobIdBatch)
        .range(from, from + 999);
      if (error) throw error;
      const page = (data ?? []) as PaymentRow[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
  }
  return rows;
}

async function loadWorkerRows(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  jobIds: string[],
) {
  const rows: WorkerRow[] = [];
  for (const jobIdBatch of chunks(jobIds, RELATED_JOB_BATCH_SIZE)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('job_workers')
        .select('job_id')
        .in('job_id', jobIdBatch)
        .range(from, from + 999);
      if (error) throw error;
      const page = (data ?? []) as WorkerRow[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
  }
  return rows;
}

async function loadFundingRequests(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  jobIds: string[],
) {
  const rows: FundingRequestRow[] = [];
  for (const jobIdBatch of chunks(jobIds, RELATED_JOB_BATCH_SIZE)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('job_funding_requests')
        .select('job_id, status, settlement_status')
        .in('job_id', jobIdBatch)
        .range(from, from + 999);
      if (error) throw error;
      const page = (data ?? []) as FundingRequestRow[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
  }
  return rows;
}

export default function Dashboard() {
  const supabase = getSupabaseBrowserClient();
  const { user, loading: authLoading } = useAuth();
  const [jobs, setJobs] = useState<DashboardJob[]>([]);
  const [financeAllowed, setFinanceAllowed] = useState(false);
  const [canCreateJobs, setCanCreateJobs] = useState(false);
  const [restrictedJobView, setRestrictedJobView] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<JobFilter>('all');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const loadDashboard = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(false);
    if (!supabase) {
      console.error('Dashboard ачаалсангүй: Supabase client тохиргоогүй байна.');
      setError(true);
      setLoading(false);
      return;
    }

    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('organization_members')
        .select('organization_id, role')
        .eq('user_id', user.id);
      if (membershipError) throw membershipError;

      const systemAdmin = user.email?.toLowerCase() === 'enkhjin.u1@gmail.com';
      const membershipRows = (memberships ?? []) as Membership[];
      const financialOrganizationIds = new Set(membershipRows
        .filter((membership) => ['owner', 'admin', 'manager', 'accountant'].includes(membership.role))
        .map((membership) => membership.organization_id));
      setCanCreateJobs(systemAdmin || membershipRows.some((membership) =>
        ['owner', 'admin', 'manager'].includes(membership.role),
      ));
      const canViewFinancials = systemAdmin || financialOrganizationIds.size > 0;
      setFinanceAllowed(canViewFinancials);
      setRestrictedJobView(!systemAdmin && membershipRows
        .every((membership) => membership.role === 'worker'));

      const columns = [
        'id', 'organization_id', 'display_id', 'location', 'work_date', 'work_description', 'name',
        ...(canViewFinancials ? ['revenue'] : []),
        'job_status', 'execution_status', 'progress_percent', 'final_calculation_status', 'act_status',
        'invoice_status', 'receipt_status', 'payment_status', 'created_at',
      ].join(', ');
      const rawJobs: RawJob[] = [];
      for (let from = 0; ; from += LOAD_BATCH_SIZE) {
        const { data, error: jobsError } = await supabase
          .from('jobs')
          .select(columns)
          .order('work_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, from + LOAD_BATCH_SIZE - 1);
        if (jobsError) throw jobsError;
        const batch = (data ?? []) as unknown as RawJob[];
        rawJobs.push(...batch);
        if (batch.length < LOAD_BATCH_SIZE) break;
      }

      if (rawJobs.length === 0) {
        setJobs([]);
        setSelectedJobId(null);
        setLoading(false);
        return;
      }

      const financeJobIds = rawJobs
        .filter((job) => systemAdmin || financialOrganizationIds.has(job.organization_id))
        .map((job) => job.id);
      const [payments, workerRows, fundingRequests] = financeJobIds.length > 0
        ? await Promise.all([
          loadPayments(supabase, financeJobIds),
          loadWorkerRows(supabase, financeJobIds),
          loadFundingRequests(supabase, financeJobIds),
        ])
        : [[], [], []] as [PaymentRow[], WorkerRow[], FundingRequestRow[]];
      const paidByJob = new Map<string, number>();
      payments.forEach((payment) => {
        paidByJob.set(payment.job_id, (paidByJob.get(payment.job_id) ?? 0) + Number(payment.amount));
      });
      const workersByJob = new Map<string, number>();
      workerRows.forEach((worker) => workersByJob.set(worker.job_id, (workersByJob.get(worker.job_id) ?? 0) + 1));
      const fundingByJob = new Map<string, FundingRequestRow[]>();
      fundingRequests.forEach((request) => {
        const jobRequests = fundingByJob.get(request.job_id) ?? [];
        jobRequests.push(request);
        fundingByJob.set(request.job_id, jobRequests);
      });

      const nextJobs = rawJobs.map((job) => {
        const financeVisible = systemAdmin || financialOrganizationIds.has(job.organization_id);
        const totalPaid = financeVisible ? paidByJob.get(job.id) ?? 0 : 0;
        const revenue = financeVisible ? job.revenue : null;
        const parsedRevenue = revenue === null ? null : Number(revenue);
        const jobFundingRequests = financeVisible ? fundingByJob.get(job.id) ?? [] : [];
        return {
          ...job,
          revenue,
          funding_request_count: jobFundingRequests.length,
          funding_pending_count: jobFundingRequests.filter((request) => request.status === 'PENDING').length,
          funding_settlement_open_count: jobFundingRequests.filter((request) =>
            request.settlement_status === 'UNSETTLED',
          ).length,
          total_paid: totalPaid,
          balance: parsedRevenue === null || !Number.isFinite(parsedRevenue)
            ? null
            : Math.max(0, parsedRevenue - totalPaid),
          worker_count: financeVisible ? workersByJob.get(job.id) ?? 0 : null,
          finance_visible: financeVisible,
        };
      });
      setJobs(nextJobs);
      setSelectedJobId((current) =>
        nextJobs.some((job) => job.id === current)
          ? current
          : buildAttentionItems(nextJobs, localDateString())[0]?.job.id ??
            nextJobs.find((job) => job.job_status !== 'CLOSED')?.id ?? nextJobs[0].id,
      );
      setLoading(false);
    } catch (requestError) {
      console.error('Dashboard мэдээллийг Supabase-ээс уншихад алдаа гарлаа:', requestError);
      setError(true);
      setLoading(false);
    }
  }, [authLoading, supabase, user]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const today = localDateString();
  const filteredJobs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('mn-MN');
    const attention = new Map(buildAttentionItems(jobs, today).map((item) => [item.job.id, item.priority]));
    return jobs
      .filter((job) => matchesJobFilter(job, filter))
      .filter((job) => !query || `${job.display_id} ${getJobName(job)} ${job.location}`.toLocaleLowerCase('mn-MN').includes(query))
      .sort((left, right) => {
        const leftAttention = attention.get(left.id);
        const rightAttention = attention.get(right.id);
        if (leftAttention !== undefined || rightAttention !== undefined) {
          if (leftAttention === undefined) return 1;
          if (rightAttention === undefined) return -1;
          if (leftAttention !== rightAttention) return leftAttention - rightAttention;
        }
        const leftActiveExecution = left.execution_status === 'IN_PROGRESS' && left.job_status !== 'CLOSED';
        const rightActiveExecution = right.execution_status === 'IN_PROGRESS' && right.job_status !== 'CLOSED';
        if (leftActiveExecution !== rightActiveExecution) return leftActiveExecution ? -1 : 1;
        if ((left.job_status === 'CLOSED') !== (right.job_status === 'CLOSED')) return left.job_status === 'CLOSED' ? 1 : -1;
        return right.created_at.localeCompare(left.created_at);
      });
  }, [filter, jobs, search, today]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const pageJobs = filteredJobs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? null;

  function changeFilter(nextFilter: JobFilter) {
    setFilter(nextFilter);
    setPage(0);
    document.getElementById('job-progress-section')?.scrollIntoView({ block: 'start' });
  }

  function changeSearch(value: string) {
    setSearch(value);
    setPage(0);
  }

  return (
    <Layout>
      <div className="executive-dashboard">
        <DashboardHeader canCreateJob={canCreateJobs} />
        {loading ? <DashboardSkeleton /> : error ? <DashboardRetry onRetry={() => void loadDashboard()} /> : jobs.length === 0 ? (
          <DashboardEmptyState canCreateJob={canCreateJobs} restricted={restrictedJobView} />
        ) : (
          <>
            <DashboardKPICards jobs={jobs} financeAllowed={financeAllowed} onSelect={changeFilter} />
            <AttentionJobs jobs={jobs} today={today} />
            <section id="job-progress-section" className="dashboard-panel jobs-panel" aria-labelledby="job-progress-heading">
              <div className="dashboard-section-heading job-table-heading">
                <div><p className="eyebrow">Явц ба хүлээгдэж буй ажил</p><h2 id="job-progress-heading">Ажлын явц</h2></div>
                <span className="section-count">{filteredJobs.length} ажил</span>
              </div>
              <JobSearchControls search={search} onSearch={changeSearch} filter={filter} onFilter={changeFilter} />
              {pageJobs.length === 0 ? (
                <p className="dashboard-inline-empty">Хайлтад тохирох ажил олдсонгүй.</p>
              ) : (
                <JobProgressTable
                  jobs={pageJobs}
                  selectedJobId={selectedJobId}
                  today={today}
                  onSelect={setSelectedJobId}
                />
              )}
              {filteredJobs.length > PAGE_SIZE && (
                <div className="job-pagination">
                  <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filteredJobs.length)} / {filteredJobs.length}</span>
                  <button type="button" className="secondary-button" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Өмнөх</button>
                  <button type="button" className="secondary-button" disabled={page + 1 >= totalPages} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}>Дараах</button>
                </div>
              )}
              <div className="dashboard-all-jobs"><a href="/projects">Бүгдийг харах <span aria-hidden="true">→</span></a></div>
            </section>
            {selectedJob && (
              <JobProgressTracker job={selectedJob} today={today} />
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
