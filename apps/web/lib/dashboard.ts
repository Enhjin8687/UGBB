export type JobStatus =
  | 'REGISTERED'
  | 'PRE_BUDGET'
  | 'ORDER_CONFIRMED'
  | 'IN_PROGRESS'
  | 'FINAL_CALCULATED'
  | 'ACT'
  | 'INVOICE'
  | 'RECEIPT'
  | 'PAYMENT'
  | 'CLOSED';

export type DashboardJob = {
  id: string;
  organization_id: string;
  display_id: string;
  location: string;
  work_date: string;
  work_description: string;
  name: string | null;
  revenue: number | string | null;
  job_status: JobStatus;
  execution_status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  progress_percent: number | string;
  final_calculation_status: 'DRAFT' | 'APPROVED';
  act_status: 'PENDING' | 'APPROVED' | 'NOT_REQUIRED';
  invoice_status: 'NOT_SENT' | 'SENT' | 'NOT_REQUIRED';
  receipt_status: 'NOT_REGISTERED' | 'REGISTERED' | 'NOT_REQUIRED';
  payment_status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
  created_at: string;
  funding_request_count: number;
  funding_pending_count: number;
  funding_settlement_open_count: number;
  total_paid: number;
  balance: number | null;
  worker_count: number | null;
  finance_visible: boolean;
};

export type AttentionKind = 'overdue' | 'funding' | 'act' | 'invoice' | 'receipt' | 'payment' | 'execution';
export type AttentionItem = {
  job: DashboardJob;
  kind: AttentionKind;
  title: string;
  action: string;
  tab: string;
  detail: string;
  otherIssueCount: number;
  priority: number;
};

export type StageState = 'done' | 'focus' | 'pending' | 'not-required' | 'delayed';
export type DashboardStage = {
  label: string;
  status: StageState;
  detail: string;
};

export type JobFilter = 'all' | 'active' | 'closed' | 'execution' | 'act' | 'payment' | 'balance';

function moneyNumber(value: number | string | null) {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getJobName(job: DashboardJob) {
  return job.name?.trim() || job.work_description;
}

function issueList(job: DashboardJob, today: string): Omit<AttentionItem, 'job' | 'otherIssueCount'>[] {
  const issues: Omit<AttentionItem, 'job' | 'otherIssueCount'>[] = [];
  const isExecutionIncomplete = job.execution_status !== 'COMPLETED' && job.job_status !== 'CLOSED';

  if (isExecutionIncomplete && job.work_date < today) {
    issues.push({
      kind: 'overdue',
      title: 'Ажлын товлосон огноо өнгөрсөн',
      action: 'Гүйцэтгэлийг шалгах',
      tab: 'execution',
      detail: job.work_date,
      priority: 0,
    });
  }
  if (job.funding_pending_count > 0 && job.job_status !== 'CLOSED') {
    issues.push({
      kind: 'funding',
      title: 'Санхүүжилтийн хүсэлт хүлээж байна',
      action: 'Санхүүжилтийн хүсэлт шалгах',
      tab: 'funding',
      detail: `${job.funding_pending_count} хүсэлт хүлээгдэж байна`,
      priority: 1,
    });
  }
  if (job.funding_settlement_open_count > 0 && job.job_status !== 'CLOSED') {
    issues.push({
      kind: 'funding',
      title: 'Санхүүжилтийн тооцоо дутуу',
      action: 'Санхүүжилтийн тооцоо нийлэх',
      tab: 'funding',
      detail: `${job.funding_settlement_open_count} хүсэлтийн тооцоо нээлттэй`,
      priority: 2,
    });
  }
  if (job.execution_status === 'COMPLETED' && job.act_status === 'PENDING') {
    issues.push({
      kind: 'act',
      title: 'Акт хүлээж байна',
      action: 'Актын мэдээлэл оруулах',
      tab: 'documents',
      detail: 'Гүйцэтгэл дууссан',
      priority: 3,
    });
  }
  const prerequisitesComplete =
    job.execution_status === 'COMPLETED' &&
    job.final_calculation_status === 'APPROVED' &&
    ['APPROVED', 'NOT_REQUIRED'].includes(job.act_status);
  if (prerequisitesComplete && job.invoice_status === 'NOT_SENT') {
    issues.push({
      kind: 'invoice',
      title: 'Нэхэмжлэх илгээгээгүй',
      action: 'Нэхэмжлэхийн мэдээлэл оруулах',
      tab: 'documents',
      detail: 'Эцсийн тооцоо батлагдсан',
      priority: 4,
    });
  }
  const invoiceReady = ['SENT', 'NOT_REQUIRED'].includes(job.invoice_status);
  if (invoiceReady && job.receipt_status === 'NOT_REGISTERED' && job.total_paid > 0) {
    issues.push({
      kind: 'receipt',
      title: 'Баримт бүртгээгүй',
      action: 'Баримтын мэдээлэл оруулах',
      tab: 'documents',
      detail: 'Төлбөр хүлээн авсан',
      priority: 5,
    });
  }

  const revenue = moneyNumber(job.revenue);
  const balance = revenue === null ? null : Math.max(0, revenue - job.total_paid);
  const paymentStageReached =
    job.invoice_status === 'SENT' ||
    job.job_status === 'PAYMENT' ||
    job.job_status === 'CLOSED';
  if (
    job.finance_visible &&
    job.final_calculation_status === 'APPROVED' &&
    paymentStageReached &&
    balance === null
  ) {
    issues.push({
      kind: 'payment',
      title: 'Төлбөрийн дүн тодорхойгүй',
      action: 'Үнийн дүн бүртгэх',
      tab: 'finance',
      detail: 'Батлагдсан ажилд нийт үнэ бүртгээгүй',
      priority: 6,
    });
  }
  if (
    job.final_calculation_status === 'APPROVED' &&
    paymentStageReached &&
    balance !== null &&
    balance > 0
  ) {
    issues.push({
      kind: 'payment',
      title: job.total_paid > 0 ? 'Хэсэгчлэн төлөгдсөн' : 'Төлбөр хүлээж байна',
      action: 'Төлбөр бүртгэх',
      tab: 'payments',
      detail: `Үлдэгдэл: ${formatMoney(balance)}`,
      priority: 6,
    });
  }
  if (isExecutionIncomplete && job.job_status === 'IN_PROGRESS' && job.execution_status === 'NOT_STARTED') {
    issues.push({
      kind: 'execution',
      title: 'Гүйцэтгэл удааширсан',
      action: 'Гүйцэтгэлийн явц шалгах',
      tab: 'execution',
      detail: 'Ажил эхэлсэн төлөвтэй боловч гүйцэтгэл эхлээгүй',
      priority: 7,
    });
  }
  return issues.sort((left, right) => left.priority - right.priority);
}

export function buildAttentionItems(jobs: DashboardJob[], today: string): AttentionItem[] {
  return jobs
    .map((job) => {
      const issues = issueList(job, today);
      const firstIssue = issues[0];
      return firstIssue
        ? { ...firstIssue, job, otherIssueCount: issues.length - 1 }
        : null;
    })
    .filter((item): item is AttentionItem => item !== null)
    .sort((left, right) =>
      left.priority - right.priority ||
      left.job.work_date.localeCompare(right.job.work_date) ||
      right.job.created_at.localeCompare(left.job.created_at),
    );
}

export function getNextAction(job: DashboardJob, today: string) {
  const issue = issueList(job, today)[0];
  if (job.job_status === 'CLOSED') return 'Хаагдсан';
  if (issue) return issue.action;
  if (job.execution_status !== 'COMPLETED') return 'Гүйцэтгэлийг эхлүүлэх';
  if (job.funding_pending_count > 0) return 'Санхүүжилтийн хүсэлт шалгах';
  if (job.final_calculation_status !== 'APPROVED') return 'Эцсийн тооцоог батлах';
  if (job.act_status === 'PENDING') return 'Акт батлах';
  if (job.invoice_status === 'NOT_SENT') return 'Нэхэмжлэх илгээх';
  if (job.balance !== null && job.balance > 0) return 'Төлбөр бүртгэх';
  if (job.receipt_status === 'NOT_REGISTERED' && job.total_paid > 0) return 'Баримт бүртгэх';
  return 'Ажлыг хаах';
}

export function getCurrentStage(job: DashboardJob) {
  if (job.job_status === 'CLOSED') return 'Хаалт';
  if (job.execution_status !== 'COMPLETED') return 'Гүйцэтгэл';
  if (job.funding_pending_count > 0 || job.funding_settlement_open_count > 0) return 'Санхүүжилт';
  if (job.final_calculation_status !== 'APPROVED') return 'Эцсийн тооцоо';
  if (job.act_status === 'PENDING') return 'Акт';
  if (job.invoice_status === 'NOT_SENT') return 'Нэхэмжлэх';
  if (job.receipt_status === 'NOT_REGISTERED' && job.total_paid > 0) return 'Баримт';
  if ((job.balance !== null && job.balance > 0) || job.job_status === 'PAYMENT') return 'Төлбөр';
  return 'Хаалт';
}

export function getDashboardMetrics(jobs: DashboardJob[]) {
  const paymentStageJobs = jobs.filter((job) => job.finance_visible &&
    job.final_calculation_status === 'APPROVED' &&
    (job.invoice_status === 'SENT' || job.job_status === 'PAYMENT' || job.job_status === 'CLOSED'));
  const approvedJobs = jobs.filter((job) => job.finance_visible && job.final_calculation_status === 'APPROVED');
  return {
    running: jobs.filter((job) => job.execution_status === 'IN_PROGRESS' && job.job_status !== 'CLOSED').length,
    waitingActs: jobs.filter((job) => job.execution_status === 'COMPLETED' && job.act_status === 'PENDING').length,
    waitingPayment: paymentStageJobs.some((job) => job.balance === null)
      ? null
      : paymentStageJobs.filter((job) => job.balance !== null && job.balance > 0).length,
    receivable: approvedJobs.some((job) => job.balance === null)
      ? null
      : approvedJobs.reduce((sum, job) => sum + (job.balance ?? 0), 0),
  };
}

export function matchesJobFilter(job: DashboardJob, filter: JobFilter) {
  switch (filter) {
    case 'active':
      return job.job_status !== 'CLOSED';
    case 'closed':
      return job.job_status === 'CLOSED';
    case 'execution':
      return job.execution_status === 'IN_PROGRESS';
    case 'act':
      return job.execution_status === 'COMPLETED' && job.act_status === 'PENDING';
    case 'payment':
      return job.finance_visible &&
        job.final_calculation_status === 'APPROVED' &&
        (job.balance === null || job.balance > 0) &&
        (job.invoice_status === 'SENT' || job.job_status === 'PAYMENT' || job.job_status === 'CLOSED');
    case 'balance':
      return job.finance_visible && job.final_calculation_status === 'APPROVED' &&
        (job.balance === null || job.balance > 0);
    default:
      return true;
  }
}

export function getDashboardStages(job: DashboardJob, today: string): DashboardStage[] {
  const delayed = job.execution_status !== 'COMPLETED' && job.job_status !== 'CLOSED' && job.work_date < today;
  const executionState: StageState = job.execution_status === 'COMPLETED'
    ? 'done'
    : delayed ? 'delayed' : job.execution_status === 'IN_PROGRESS' ? 'focus' : 'pending';
  const fundingState: StageState = job.funding_pending_count > 0 || job.funding_settlement_open_count > 0
    ? 'focus'
    : job.funding_request_count > 0 ? 'done' : 'pending';
  const budgetDone = !['REGISTERED', 'PRE_BUDGET'].includes(job.job_status);
  const confirmationDone = !['REGISTERED', 'PRE_BUDGET'].includes(job.job_status);
  const actState: StageState = job.act_status === 'NOT_REQUIRED'
    ? 'not-required'
    : job.act_status === 'APPROVED' ? 'done'
      : job.execution_status === 'COMPLETED' ? 'focus' : 'pending';
  const invoiceState: StageState = job.invoice_status === 'NOT_REQUIRED'
    ? 'not-required'
    : job.invoice_status === 'SENT' ? 'done'
      : job.final_calculation_status === 'APPROVED' && ['APPROVED', 'NOT_REQUIRED'].includes(job.act_status)
        ? 'focus' : 'pending';
  const receiptState: StageState = job.receipt_status === 'NOT_REQUIRED'
    ? 'not-required'
    : job.receipt_status === 'REGISTERED' ? 'done'
      : ['SENT', 'NOT_REQUIRED'].includes(job.invoice_status) ? 'focus' : 'pending';
  const paymentState: StageState = job.revenue === null
    ? job.invoice_status === 'SENT' || job.job_status === 'PAYMENT' || job.job_status === 'CLOSED' ? 'focus' : 'pending'
    : job.payment_status === 'PAID' ? 'done'
      : job.invoice_status === 'SENT' || job.job_status === 'PAYMENT' || job.job_status === 'CLOSED' ? 'focus' : 'pending';
  const readyToClose =
    job.execution_status === 'COMPLETED' &&
    job.final_calculation_status === 'APPROVED' &&
    ['APPROVED', 'NOT_REQUIRED'].includes(job.act_status) &&
    ['SENT', 'NOT_REQUIRED'].includes(job.invoice_status) &&
    ['REGISTERED', 'NOT_REQUIRED'].includes(job.receipt_status) &&
    job.funding_settlement_open_count === 0 &&
    job.revenue !== null &&
    job.payment_status === 'PAID';
  return [
    { label: 'Бүртгэл', status: 'done', detail: 'Ажил бүртгэгдсэн' },
    { label: 'Төсөв', status: budgetDone ? 'done' : job.job_status === 'PRE_BUDGET' ? 'focus' : 'pending', detail: budgetDone ? 'Бүртгэлийн шат ахисан' : 'Төсвийн шат' },
    { label: 'Баталгаажуулалт', status: confirmationDone ? 'done' : job.job_status === 'ORDER_CONFIRMED' ? 'focus' : 'pending', detail: confirmationDone ? 'Захиалга баталгаажсан' : 'Баталгаажуулалт хүлээгдэж байна' },
    { label: 'Гүйцэтгэл', status: executionState, detail: delayed ? `Товлосон огноо: ${job.work_date}` : executionLabel(job.execution_status) },
    { label: 'Санхүүжилт', status: fundingState, detail: job.funding_pending_count > 0
      ? `${job.funding_pending_count} хүсэлт хүлээгдэж байна`
      : job.funding_settlement_open_count > 0 ? 'Зарцуулалтын тооцоо нийлээгүй'
        : job.funding_request_count > 0 ? 'Хүсэлт бүртгэлтэй' : 'Хүсэлт бүртгээгүй' },
    { label: 'Тооцоо', status: job.final_calculation_status === 'APPROVED' ? 'done' : job.execution_status === 'COMPLETED' ? 'focus' : 'pending', detail: job.final_calculation_status === 'APPROVED' ? 'Эцсийн тооцоо батлагдсан' : 'Эцсийн тооцоо батлаагүй' },
    { label: 'Акт', status: actState, detail: actStatusLabel(job.act_status) },
    { label: 'Нэхэмжлэх', status: invoiceState, detail: invoiceStatusLabel(job.invoice_status) },
    { label: 'Баримт', status: receiptState, detail: receiptStatusLabel(job.receipt_status) },
    { label: 'Төлбөр', status: paymentState, detail: !job.finance_visible ? 'Санхүүгийн мэдээлэл эрхээр хязгаарлагдсан' : job.revenue === null ? 'Нийт үнэ бүртгээгүй' : paymentStatusLabel(job.payment_status) },
    { label: 'Хаалт', status: job.job_status === 'CLOSED' ? 'done' : readyToClose ? 'focus' : 'pending', detail: job.job_status === 'CLOSED' ? 'Ажил хаагдсан' : 'Шаардлагатай үе шат хүлээгдэж байна' },
  ];
}

function executionLabel(status: DashboardJob['execution_status']) {
  if (status === 'COMPLETED') return 'Гүйцэтгэл дууссан';
  return status === 'IN_PROGRESS' ? 'Гүйцэтгэл явагдаж байна' : 'Гүйцэтгэл эхлээгүй';
}

function actStatusLabel(status: DashboardJob['act_status']) {
  if (status === 'APPROVED') return 'Батлагдсан';
  return status === 'NOT_REQUIRED' ? 'Шаардлагагүй' : 'Хүлээгдэж байна';
}

function invoiceStatusLabel(status: DashboardJob['invoice_status']) {
  if (status === 'SENT') return 'Илгээсэн';
  return status === 'NOT_REQUIRED' ? 'Шаардлагагүй' : 'Илгээгээгүй';
}

function receiptStatusLabel(status: DashboardJob['receipt_status']) {
  if (status === 'REGISTERED') return 'Бүртгэгдсэн';
  return status === 'NOT_REQUIRED' ? 'Шаардлагагүй' : 'Бүртгээгүй';
}

function paymentStatusLabel(status: DashboardJob['payment_status']) {
  if (status === 'PAID') return 'Бүрэн төлөгдсөн';
  return status === 'PARTIALLY_PAID' ? 'Хэсэгчлэн төлөгдсөн' : 'Төлбөр хүлээж байна';
}

export function formatMoney(value: number | string | null, empty = 'Тодорхойгүй') {
  const number = moneyNumber(value);
  return number === null ? empty : `${new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 }).format(number)}₮`;
}

