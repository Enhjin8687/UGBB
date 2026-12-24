import { Layout } from '../../components/Layout';
import { JobFundingSection, emptyFundingSummary, type FundingSummary } from '../../components/projects/JobFundingSection';
import { useAuth } from '../../lib/auth/AuthProvider';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Job = {
  id: string;
  organization_id: string;
  display_id: string;
  location: string;
  work_date: string;
  work_description: string;
  description: string | null;
  name: string | null;
  client_id: string | null;
  client_contact_id: string | null;
  revenue: number | string | null;
  execution_status: string;
  progress_percent: number | string;
  job_status: string;
  payment_status: string;
  final_calculation_status: string;
  act_status: string;
  invoice_status: string;
  receipt_status: string;
  manual_completed: boolean;
  closed_at: string | null;
  closed_by: string | null;
  close_reason: string | null;
  reopened_at: string | null;
  reopened_by: string | null;
  reopen_reason: string | null;
};

type Task = { id: string; task_type: string; status: string; transport_status: string | null; requires_return: boolean; status_date: string | null; description: string | null };
type Employee = { id: string; name: string };
type Worker = { id: string; employee_id: string | null; employee_name: string; role_description: string | null; description: string | null; work_date: string; worked_hours: number | string | null; hourly_rate: number | string | null; daily_rate: number | string | null; fixed_amount: number | string | null; calculation_type: string; total_pay: number | string | null; salary_paid: boolean; salary_paid_at: string | null; salary_paid_by: string | null };
type Material = { id: string; name: string; unit_price: number | string; quantity: number | string; total_cost: number | string; status: string };
type CostItem = { id: string; category: string; amount: number | string; description: string | null; is_estimated: boolean; source_type: string | null; source_id: string | null; created_at: string };
type Payment = { id: string; payment_date: string; amount: number | string; transaction_reference: string | null; description: string | null };
type DocumentRow = { id: string; status: string; date: string | null; number: string | null; amount: number | string | null; description: string | null };
type HistoryRow = { id: string; from_status: string | null; to_status: string; reason: string | null; changed_by: string | null; created_at: string };
type AuditEvent = { id: string; actor_id: string | null; actor_name: string | null; action: string; previous_value: Record<string, unknown> | null; new_value: Record<string, unknown> | null; notes: string | null; occurred_at: string };
type JobAccess = { canManageJobs: boolean; canManageFinance: boolean; canCloseJobs: boolean; canSeeFinance: boolean };
type FinancialSummary = {
  material_cost: number | string;
  labor_cost: number | string;
  transport_cost: number | string;
  other_cost: number | string;
  actual_cost: number | string;
  revenue: number | string | null;
  profit: number | string | null;
  total_paid: number | string;
  remaining_balance: number | string | null;
};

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
  REGISTERED: 'Бүртгэгдсэн',
  PRE_BUDGET: 'Төсөв боловсруулах',
  ORDER_CONFIRMED: 'Захиалга батлагдсан',
  FINAL_CALCULATED: 'Эцсийн тооцоо',
  ACT: 'Акт',
  INVOICE: 'Нэхэмжлэх',
  RECEIPT: 'Баримт',
  PAYMENT: 'Төлбөр',
  CLOSED: 'Хаагдсан',
  DRAFT: 'Ноорог',
  APPROVED: 'Батлагдсан',
  NOT_REQUIRED: 'Шаардлагагүй',
  NOT_SENT: 'Илгээгээгүй',
  SENT: 'Илгээсэн',
  NOT_REGISTERED: 'Бүртгээгүй',
  UNPAID: 'Хүлээн аваагүй',
  PARTIALLY_PAID: 'Хэсэгчлэн хүлээн авсан',
  PAID: 'Бүрэн хүлээн авсан',
  PAYMENT_ADDED: 'Хүлээн авсан төлбөр нэмсэн',
  PAYMENT_UPDATED: 'Хүлээн авсан төлбөр зассан',
  PAYMENT_DELETED: 'Хүлээн авсан төлбөр устгасан',
  RETURN_REQUIRED: 'Буцаан авах шаардлагатай',
  RETURN_NOT_REQUIRED: 'Буцаан авах шаардлагагүй',
};

const historyEventLabels: Record<string, string> = {
  PAYMENT_ADDED: 'Хүлээн авсан төлбөр нэмсэн',
  PAYMENT_UPDATED: 'Хүлээн авсан төлбөр зассан',
  PAYMENT_DELETED: 'Хүлээн авсан төлбөр устгасан',
  MATERIAL_ADDED: 'Материал нэмсэн',
  MATERIAL_UPDATED: 'Материал зассан',
  MATERIAL_DELETED: 'Материал устгасан',
  COST_ADDED: 'Зардал нэмсэн',
  COST_UPDATED: 'Зардал зассан',
  COST_DELETED: 'Зардал устгасан',
};

const jobStatusOptions = [
  'REGISTERED',
  'PRE_BUDGET',
  'ORDER_CONFIRMED',
  'IN_PROGRESS',
  'FINAL_CALCULATED',
  'ACT',
  'INVOICE',
  'RECEIPT',
  'PAYMENT',
];

const historyFieldLabels: Record<string, string> = {
  JOB_STATUS: 'Ажлын төлөв',
  TOTAL_PRICE: 'Ажлын нийт үнэ',
  EXECUTION_STATUS: 'Гүйцэтгэлийн төлөв',
  FINAL_CALCULATION_STATUS: 'Эцсийн тооцоо',
  ACT_STATUS: 'Актын төлөв',
  INVOICE_STATUS: 'Нэхэмжлэхийн төлөв',
  RECEIPT_STATUS: 'Баримтын төлөв',
  PAYMENT_STATUS: 'Захиалагчийн төлбөрийн төлөв',
};

function historyStatusLabel(value: string) {
  const separator = value.indexOf(': ');
  if (separator < 0) return statusLabels[value] ?? value;
  const field = value.slice(0, separator);
  const status = value.slice(separator + 2);
  if (field === 'TASK_STATUS') {
    const taskSeparator = status.indexOf(': ');
    if (taskSeparator >= 0) {
      const taskType = status.slice(0, taskSeparator);
      const taskStatus = status.slice(taskSeparator + 2);
      return `${taskLabels[taskType] ?? taskType}: ${statusLabels[taskStatus] ?? taskStatus}`;
    }
  }
  return `${historyFieldLabels[field] ?? field}: ${statusLabels[status] ?? status}`;
}

function friendlyError(message: string, code?: string) {
  const normalized = message.toLowerCase();
  if (message.includes('JOB_REVENUE_REQUIRED')) return 'Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг бүртгэнэ үү.';
  if (message.includes('JOB_REVENUE_MUST_BE_POSITIVE')) return 'Гэрээний нийт үнэ 0-ээс их байх ёстой.';
  if (message.includes('JOB_PAYMENT_EXCEEDS_REVENUE')) return 'Бүртгэх төлбөр нь ажлын гэрээний нийт үнээс давж болохгүй.';
  if (message.includes('JOB_PAYMENT_DUPLICATE_NOT_ALLOWED')) return 'Энэ ажилд өмнөх төлбөрийн мөр байна. Үүнийг засах эсвэл устгана уу.';
  if (message.includes('JOB_PAYMENT_JOB_CANNOT_CHANGE')) return 'Төлбөрийн мөрийг өөр ажилд шилжүүлэх боломжгүй.';
  if (normalized.includes('job_sequences')) {
    return 'Ажлын дугаар үүсгэхэд өгөгдлийн сангийн шинэчлэл шаардлагатай байна.';
  }
  if (normalized.includes('row-level security') || normalized.includes('permission denied') || code === '42501') {
    return 'Танд энэ үйлдлийг хийх эрх хүрэлцэхгүй байна.';
  }
  if (message.includes('JOB_CLOSE_REQUIREMENTS_NOT_MET')) {
    return 'Ажил хаах шаардлага биелээгүй байна. Дээрх “Хаахад дутуу” нөхцөлийг шалгана уу.';
  }
  if (message.includes('REOPEN_REASON_REQUIRED')) {
    return 'Ажил дахин нээх шалтгааныг оруулна уу.';
  }
  if (message.includes('JOB_REOPEN_PERMISSION_DENIED') || message.includes('JOB_MANAGE_PERMISSION_DENIED')) {
    return 'Танд энэ ажилд өөрчлөлт хийх эрх хүрэлцэхгүй байна.';
  }
  if (message.includes('JOB_VIEW_PERMISSION_DENIED')) return 'Танд энэ ажилд харах эрх хүрэлцэхгүй байна.';
  if (message.includes('JOB_CALCULATION_NOT_FOUND')) return 'Эцсийн тооцооны бүртгэл олдсонгүй.';
  if (code === '23505') return 'Ийм бүртгэл өмнө нь байна.';
  if (code === '23503') return 'Холбоотой бүртгэл олдсонгүй. Сонголтоо шалгана уу.';
  if (code === '23514' || code === '22P02') return 'Оруулсан утгыг шалгаад дахин оролдоно уу.';
  if (code === '23502') return 'Шаардлагатай мэдээллээ бүрэн оруулна уу.';
  return 'Үйлдэл амжилтгүй боллоо. Техникийн дэлгэрэнгүйг нээнэ үү.';
}

function money(value: number | string | null, emptyLabel = 'Бүртгээгүй') {
  if (value === null || value === undefined) return emptyLabel;
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toLocaleString('mn-MN')}₮` : emptyLabel;
}

function paymentStatusLabel(job: Pick<Job, 'revenue' | 'payment_status'>) {
  if (job.revenue === null && job.payment_status === 'PARTIALLY_PAID') {
    return 'Нийт үнэ бүртгэсний дараа тооцно';
  }
  return statusLabels[job.payment_status] ?? job.payment_status;
}

function getCloseBlockers(job: Job, funding: FundingSummary, fundingLoaded: boolean) {
  const blockers: string[] = [];
  if (job.execution_status !== 'COMPLETED') blockers.push('Гүйцэтгэл дуусаагүй байна.');
  if (job.final_calculation_status !== 'APPROVED') blockers.push('Зардлын эцсийн тооцоог батлаагүй байна.');
  if (!['APPROVED', 'NOT_REQUIRED'].includes(job.act_status)) blockers.push('Акт батлагдаагүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (!['SENT', 'NOT_REQUIRED'].includes(job.invoice_status)) blockers.push('Нэхэмжлэх илгээгдээгүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (!['REGISTERED', 'NOT_REQUIRED'].includes(job.receipt_status)) blockers.push('Баримт бүртгэгдээгүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (job.revenue === null || job.payment_status !== 'PAID') {
    blockers.push('Захиалагчийн төлбөр бүрэн ороогүй байна.');
  }
  if (!fundingLoaded) blockers.push('Санхүүжилтийн тооцоог шалгаж байна.');
  else if (funding.hasOpenSettlement || funding.unsettled > 0) blockers.push('Санхүүжилтийн зарцуулалтын тооцоо нийлээгүй байна.');
  return blockers;
}

export default function JobDetailPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const jobId = typeof router.query.id === 'string' ? router.query.id : '';
  const [job, setJob] = useState<Job | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientContactName, setClientContactName] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [transportCosts, setTransportCosts] = useState<CostItem[]>([]);
  const [costItems, setCostItems] = useState<CostItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [act, setAct] = useState<DocumentRow | null>(null);
  const [invoice, setInvoice] = useState<DocumentRow | null>(null);
  const [receipt, setReceipt] = useState<DocumentRow | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [access, setAccess] = useState<JobAccess>({ canManageJobs: false, canManageFinance: false, canCloseJobs: false, canSeeFinance: false });
  const [fundingSummary, setFundingSummary] = useState<FundingSummary>(emptyFundingSummary);
  const [fundingLoaded, setFundingLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [workerCalculationType, setWorkerCalculationType] = useState('HOURLY');
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [editingTransportCost, setEditingTransportCost] = useState<CostItem | null>(null);
  const [editingOtherCost, setEditingOtherCost] = useState<CostItem | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  function reportError(message: string, code?: string) {
    setError(friendlyError(message, code));
    setErrorDetail(message);
  }

  const updateFundingSummary = useCallback((nextSummary: FundingSummary) => {
    setFundingSummary(nextSummary);
    setFundingLoaded(true);
  }, []);

  async function load() {
    if (!jobId || authLoading) return;
    if (!supabase) {
      reportError('Supabase тохиргоо хийгдээгүй байна.');
      setLoading(false);
      return;
    }
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setErrorDetail('');
    setFundingLoaded(false);

    const [profileResult, membershipResult, jobResult] = await Promise.all([
      supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
      supabase.from('organization_members').select('organization_id, role').eq('user_id', user.id),
      supabase.from('jobs')
        .select('id, organization_id, display_id, location, work_date, work_description, name, description, client_id, client_contact_id, job_status, execution_status, progress_percent, manual_completed')
        .eq('id', jobId)
        .maybeSingle(),
    ]);
    const accessError = profileResult.error || membershipResult.error || jobResult.error;
    if (accessError) {
      reportError(accessError.message, accessError.code);
      setLoading(false);
      return;
    }
    const loadedJob = jobResult.data;
    if (!loadedJob) {
      setJob(null);
      setLoading(false);
      return;
    }
    const orgMembership = (membershipResult.data ?? []).find((row) => row.organization_id === loadedJob.organization_id);
    const membershipRole = orgMembership?.role ?? '';
    const profileRole = profileResult.data?.role ?? String(user.app_metadata.role ?? '');
    const systemAdmin = user.email?.toLowerCase() === 'enkhjin.u1@gmail.com';
    const canManageJobs = systemAdmin
      || (['owner', 'admin', 'manager'].includes(membershipRole)
        && ['owner', 'admin', 'manager'].includes(profileRole));
    const canManageFinance = systemAdmin
      || ['owner', 'admin', 'accountant'].includes(membershipRole);
    const canCloseJobs = systemAdmin || (
      ['owner', 'admin'].includes(membershipRole) && ['owner', 'admin'].includes(profileRole)
    );
    const nextAccess: JobAccess = {
      canManageJobs,
      canManageFinance,
      canCloseJobs,
      canSeeFinance: canManageJobs || canManageFinance,
    };
    setAccess(nextAccess);
    let nextClientName = '';
    let nextClientContactName = '';
    if (nextAccess.canSeeFinance && loadedJob.client_id) {
      const { data: client, error: clientError } = await supabase.from('clients')
        .select('name')
        .eq('id', loadedJob.client_id)
        .maybeSingle();
      if (clientError) {
        reportError(clientError.message, clientError.code);
        setLoading(false);
        return;
      }
      nextClientName = client?.name ?? '';
    }
    if (nextAccess.canSeeFinance && loadedJob.client_contact_id) {
      const { data: contact, error: contactError } = await supabase.from('client_contacts')
        .select('name')
        .eq('id', loadedJob.client_contact_id)
        .maybeSingle();
      if (contactError) {
        reportError(contactError.message, contactError.code);
        setLoading(false);
        return;
      }
      nextClientContactName = contact?.name ?? '';
    }

    const financialResult = nextAccess.canSeeFinance
      ? await supabase.from('jobs')
        .select('revenue, payment_status, final_calculation_status, act_status, invoice_status, receipt_status, closed_at, closed_by, close_reason, reopened_at, reopened_by, reopen_reason')
        .eq('id', jobId)
        .maybeSingle()
      : { data: null, error: null };
    if (financialResult.error) {
      reportError(financialResult.error.message, financialResult.error.code);
      setLoading(false);
      return;
    }

    const taskResult = await supabase.from('job_tasks').select('*').eq('job_id', jobId).order('task_type');
    if (taskResult.error) {
      reportError(taskResult.error.message, taskResult.error.code);
      setLoading(false);
      return;
    }
    setTasks((taskResult.data ?? []) as Task[]);

    let nextWorkers: Worker[] = [];
    let nextMaterials: Material[] = [];
    let nextCosts: CostItem[] = [];
    let nextPayments: Payment[] = [];
    let nextEmployees: Employee[] = [];
    let nextHistory: HistoryRow[] = [];
    let nextAuditEvents: AuditEvent[] = [];
    let nextSummary: FinancialSummary | null = null;
    let nextAct: DocumentRow | null = null;
    let nextInvoice: DocumentRow | null = null;
    let nextReceipt: DocumentRow | null = null;

    if (nextAccess.canSeeFinance) {
      const [workerResult, materialResult, costResult, paymentResult, summaryResult, historyResult, auditResult, employeeResult] = await Promise.all([
        supabase.from('job_workers').select('*').eq('job_id', jobId).order('work_date'),
        supabase.from('job_materials').select('*').eq('job_id', jobId).order('created_at'),
        supabase.from('job_cost_items').select('id, category, amount, description, is_estimated, source_type, source_id, created_at').eq('job_id', jobId).eq('is_estimated', false).order('created_at'),
        supabase.from('job_payments').select('*').eq('job_id', jobId).order('payment_date'),
        supabase.rpc('job_financial_summary', { p_job_id: jobId }),
        supabase.from('job_status_history').select('*').eq('job_id', jobId).order('created_at', { ascending: false }),
        supabase.from('job_audit_events').select('*').eq('job_id', jobId).order('occurred_at', { ascending: false }),
        supabase.from('employees').select('id, name').eq('organization_id', loadedJob.organization_id).eq('active', true).order('name'),
      ]);
      const financeError = [workerResult, materialResult, costResult, paymentResult, summaryResult, historyResult, auditResult, employeeResult]
        .find((result) => result.error)?.error;
      if (financeError) {
        reportError(financeError.message, financeError.code);
        setLoading(false);
        return;
      }

      nextWorkers = (workerResult.data ?? []) as Worker[];
      nextMaterials = (materialResult.data ?? []) as Material[];
      nextCosts = (costResult.data ?? []) as CostItem[];
      nextPayments = (paymentResult.data ?? []) as Payment[];
      nextHistory = (historyResult.data ?? []) as HistoryRow[];
      nextAuditEvents = (auditResult.data ?? []) as AuditEvent[];
      nextEmployees = (employeeResult.data ?? []) as Employee[];
      const summaryRows = Array.isArray(summaryResult.data) ? summaryResult.data : [];
      nextSummary = summaryRows[0] ? summaryRows[0] as FinancialSummary : null;

      if (nextAccess.canManageJobs) {
        const [actResult, invoiceResult, receiptResult] = await Promise.all([
          supabase.from('job_acts').select('id, status, act_date, act_number, description').eq('job_id', jobId).maybeSingle(),
          supabase.from('job_invoices').select('id, status, invoice_date, invoice_number, description').eq('job_id', jobId).maybeSingle(),
          supabase.from('job_receipts').select('id, status, receipt_date, receipt_number, description').eq('job_id', jobId).maybeSingle(),
        ]);
        const documentError = [actResult, invoiceResult, receiptResult].find((result) => result.error)?.error;
        if (documentError) {
          reportError(documentError.message, documentError.code);
          setLoading(false);
          return;
        }
        nextAct = actResult.data ? { id: actResult.data.id, status: actResult.data.status, date: actResult.data.act_date, number: actResult.data.act_number, amount: null, description: actResult.data.description } : null;
        nextInvoice = invoiceResult.data ? { id: invoiceResult.data.id, status: invoiceResult.data.status, date: invoiceResult.data.invoice_date, number: invoiceResult.data.invoice_number, amount: null, description: invoiceResult.data.description } : null;
        nextReceipt = receiptResult.data ? { id: receiptResult.data.id, status: receiptResult.data.status, date: receiptResult.data.receipt_date, number: receiptResult.data.receipt_number, amount: null, description: receiptResult.data.description } : null;
      }
    }

    setJob({
      ...loadedJob,
      ...(financialResult.data ?? {}),
      revenue: financialResult.data?.revenue ?? null,
      payment_status: financialResult.data?.payment_status ?? 'UNPAID',
      final_calculation_status: financialResult.data?.final_calculation_status ?? 'DRAFT',
      act_status: financialResult.data?.act_status ?? 'PENDING',
      invoice_status: financialResult.data?.invoice_status ?? 'NOT_SENT',
      receipt_status: financialResult.data?.receipt_status ?? 'NOT_REGISTERED',
      closed_at: financialResult.data?.closed_at ?? null,
      closed_by: financialResult.data?.closed_by ?? null,
      close_reason: financialResult.data?.close_reason ?? null,
      reopened_at: financialResult.data?.reopened_at ?? null,
      reopened_by: financialResult.data?.reopened_by ?? null,
      reopen_reason: financialResult.data?.reopen_reason ?? null,
    } as Job);
    setClientName(nextClientName);
    setClientContactName(nextClientContactName);
    setWorkers(nextWorkers);
    setMaterials(nextMaterials);
    setCostItems(nextCosts);
    setTransportCosts(nextCosts.filter((item) => item.category === 'TRANSPORT'));
    setPayments(nextPayments);
    setEmployees(nextEmployees);
    setSummary(nextSummary);
    setHistory(nextHistory);
    setAuditEvents(nextAuditEvents);
    setAct(nextAct);
    setInvoice(nextInvoice);
    setReceipt(nextReceipt);
    if (!nextAccess.canSeeFinance) updateFundingSummary(emptyFundingSummary);
    setLoading(false);
  }

  useEffect(() => { if (jobId && !authLoading) void load(); }, [jobId, user?.id, authLoading]);

  useEffect(() => {
    const requestedTab = router.query.tab;
    if (typeof requestedTab === 'string') {
      const target = requestedTab === 'finance' ? 'expenses'
        : requestedTab === 'documents' ? 'act'
          : requestedTab === 'workers' ? 'workers'
            : requestedTab === 'payments' ? 'payments'
              : requestedTab === 'history' ? 'history'
                : requestedTab;
      window.setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
    }
  }, [router.query.tab]);

  async function updateTask(task: Task, changes: Partial<Pick<Task, 'status' | 'transport_status' | 'requires_return' | 'status_date' | 'description'>>) {
    if (!supabase) return;
    setSaving(true);
    const nextRequiresReturn = changes.requires_return ?? task.requires_return;
    let nextStatus = changes.status ?? task.status;
    let transportStatus = changes.transport_status ?? task.transport_status;
    if (task.task_type === 'TRANSPORT' && changes.transport_status === 'DELIVERED') {
      nextStatus = nextRequiresReturn ? 'IN_PROGRESS' : 'COMPLETED';
    } else if (task.task_type === 'TRANSPORT' && changes.transport_status === 'RETURN_REQUIRED') {
      nextStatus = 'IN_PROGRESS';
    } else if (task.task_type === 'TRANSPORT'
      && ['RETURNED', 'RETURN_NOT_REQUIRED'].includes(changes.transport_status ?? '')) {
      nextStatus = 'COMPLETED';
    }
    if (task.task_type === 'TRANSPORT' && changes.requires_return !== undefined) {
      if (nextRequiresReturn && ['RETURN_NOT_REQUIRED', 'DELIVERED'].includes(transportStatus ?? '')) {
        transportStatus = 'RETURN_REQUIRED';
        nextStatus = 'IN_PROGRESS';
      }
      if (!nextRequiresReturn && transportStatus === 'RETURN_REQUIRED') {
        transportStatus = 'RETURN_NOT_REQUIRED';
        nextStatus = 'COMPLETED';
      }
    }
    if (task.task_type === 'TRANSPORT' && changes.status === 'COMPLETED'
      && ['PENDING', 'DELIVERED'].includes(transportStatus ?? '')) {
      transportStatus = nextRequiresReturn ? 'RETURN_REQUIRED' : 'RETURN_NOT_REQUIRED';
      nextStatus = nextRequiresReturn ? 'IN_PROGRESS' : 'COMPLETED';
    } else if (task.task_type === 'TRANSPORT' && transportStatus === 'RETURN_REQUIRED') {
      nextStatus = 'IN_PROGRESS';
    }
    const hasExecutionChange = changes.status !== undefined || changes.transport_status !== undefined
      || changes.requires_return !== undefined;
    const payload = {
      status: nextStatus,
      transport_status: transportStatus,
      requires_return: nextRequiresReturn,
      status_date: changes.status_date ?? (hasExecutionChange ? new Date().toISOString().slice(0, 10) : task.status_date),
      description: changes.description ?? task.description,
    };
    const { data, error: updateError } = await supabase.from('job_tasks')
      .update(payload)
      .eq('id', task.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (updateError) {
      await load();
      reportError(updateError.message, updateError.code);
    }
    else if (!data) {
      await load();
      reportError('Ажлын төлөв шинэчлэгдсэнгүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    }
    else await load();
  }

  async function updateManualExecution(completed: boolean) {
    if (!supabase || !job) return;
    setSaving(true);
    const { error: updateError } = await supabase.from('jobs')
      .update({ manual_completed: completed })
      .eq('id', job.id);
    setSaving(false);
    if (updateError) {
      reportError(updateError.message, updateError.code);
      return;
    }
    await load();
  }

  async function updateJobStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const nextStatus = String(new FormData(event.currentTarget).get('job_status') ?? '');
    if (!jobStatusOptions.includes(nextStatus)) {
      reportError('Сонгосон ажлын төлөв боломжгүй байна.');
      return;
    }
    if (nextStatus === job.job_status) return;
    setSaving(true);
    const { data, error: updateError } = await supabase.from('jobs')
      .update({ job_status: nextStatus })
      .eq('id', job.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (updateError) {
      await load();
      reportError(updateError.message, updateError.code);
    }
    else if (!data) {
      await load();
      reportError('Ажлын төлөв шинэчлэгдсэнгүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    }
    else await load();
  }

  async function saveWorker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    const employeeId = String(form.get('employee_id') ?? '');
    const employeeName = employees.find((employee) => employee.id === employeeId)?.name || String(form.get('employee_name') ?? '').trim();
    if (!employeeName) {
      reportError('Ажилтны нэр шаардлагатай.');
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
    const result = editingWorker
      ? await supabase.from('job_workers').update(payload).eq('id', editingWorker.id)
      : await supabase.from('job_workers').insert(payload);
    setSaving(false);
    if (result.error) reportError(result.error.message, result.error.code);
    else {
      formElement.reset();
      setSelectedEmployeeId('');
      setWorkerCalculationType('HOURLY');
      setEditingWorker(null);
      await load();
    }
  }

  async function deleteWorker(worker: Worker) {
    if (!supabase || !window.confirm(`${worker.employee_name} ажилтны бүртгэлийг устгах уу?`)) return;
    setSaving(true);
    const { error: deleteError } = await supabase.from('job_workers').delete().eq('id', worker.id);
    setSaving(false);
    if (deleteError) reportError(deleteError.message, deleteError.code);
    else {
      if (editingWorker?.id === worker.id) setEditingWorker(null);
      await load();
    }
  }

  async function saveMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    const payload = {
      organization_id: job.organization_id,
      job_id: job.id,
      name: String(form.get('name') ?? '').trim(),
      unit_price: Number(form.get('unit_price')),
      quantity: Number(form.get('quantity')),
      status: editingMaterial ? String(form.get('status') ?? editingMaterial.status) : 'NOT_STARTED',
    };
    const result = editingMaterial
      ? await supabase.from('job_materials').update(payload).eq('id', editingMaterial.id).select('id').maybeSingle()
      : await supabase.from('job_materials').insert(payload).select('id').single();
    setSaving(false);
    if (result.error) reportError(result.error.message, result.error.code);
    else if (!result.data) reportError('Материал хадгалагдсангүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    else {
      formElement.reset();
      setEditingMaterial(null);
      await load();
    }
  }

  async function deleteMaterial(material: Material) {
    if (!supabase || !window.confirm(`"${material.name}" материалыг устгах уу?`)) return;
    setSaving(true);
    const { data, error: deleteError } = await supabase.from('job_materials')
      .delete()
      .eq('id', material.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (deleteError) reportError(deleteError.message, deleteError.code);
    else if (!data) reportError('Материал устгагдсангүй. Танд устгах эрх байгаа эсэхийг шалгана уу.');
    else {
      if (editingMaterial?.id === material.id) setEditingMaterial(null);
      await load();
    }
  }

  async function saveTransportCost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = Number(form.get('amount'));
    if (!Number.isFinite(amount) || amount <= 0) {
      reportError('Тээврийн зардал 0-ээс их байх ёстой.');
      return;
    }
    const payload = {
      organization_id: job.organization_id,
      job_id: job.id,
      category: 'TRANSPORT',
      is_estimated: false,
      amount,
      description: String(form.get('description') ?? '').trim() || null,
    };
    setSaving(true);
    const result = editingTransportCost
      ? await supabase.from('job_cost_items').update(payload).eq('id', editingTransportCost.id).select('id').maybeSingle()
      : await supabase.from('job_cost_items').insert(payload).select('id').single();
    setSaving(false);
    if (result.error) reportError(result.error.message, result.error.code);
    else if (!result.data) reportError('Тээврийн зардал хадгалагдсангүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    else {
      formElement.reset();
      setEditingTransportCost(null);
      await load();
    }
  }

  async function deleteTransportCost(item: CostItem) {
    if (!supabase || !window.confirm('Энэ тээврийн зардлыг устгах уу?')) return;
    setSaving(true);
    const { data, error: deleteError } = await supabase.from('job_cost_items')
      .delete()
      .eq('id', item.id)
      .eq('category', 'TRANSPORT')
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (deleteError) reportError(deleteError.message, deleteError.code);
    else if (!data) reportError('Тээврийн зардал устгагдсангүй. Танд устгах эрх байгаа эсэхийг шалгана уу.');
    else {
      if (editingTransportCost?.id === item.id) setEditingTransportCost(null);
      await load();
    }
  }

  async function saveOtherCost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = Number(form.get('amount'));
    if (!Number.isFinite(amount) || amount <= 0) {
      reportError('Бусад зардал 0-ээс их байх ёстой.');
      return;
    }
    const payload = {
      organization_id: job.organization_id,
      job_id: job.id,
      category: 'OTHER',
      is_estimated: false,
      amount,
      description: String(form.get('description') ?? '').trim() || null,
    };
    setSaving(true);
    const result = editingOtherCost
      ? await supabase.from('job_cost_items').update(payload).eq('id', editingOtherCost.id).select('id').maybeSingle()
      : await supabase.from('job_cost_items').insert(payload).select('id').single();
    setSaving(false);
    if (result.error) reportError(result.error.message, result.error.code);
    else if (!result.data) reportError('Бусад зардал хадгалагдсангүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    else {
      formElement.reset();
      setEditingOtherCost(null);
      await load();
    }
  }

  async function deleteOtherCost(item: CostItem) {
    if (!supabase || !window.confirm('Энэ бусад зардлыг устгах уу?')) return;
    setSaving(true);
    const { data, error: deleteError } = await supabase.from('job_cost_items')
      .delete()
      .eq('id', item.id)
      .eq('category', 'OTHER')
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (deleteError) reportError(deleteError.message, deleteError.code);
    else if (!data) reportError('Бусад зардал устгагдсангүй. Танд устгах эрх байгаа эсэхийг шалгана уу.');
    else {
      if (editingOtherCost?.id === item.id) setEditingOtherCost(null);
      await load();
    }
  }

  async function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    if (job.job_status === 'CLOSED') {
      reportError('Төлбөрийн бүртгэлийг өөрчлөхийн өмнө ажлыг дахин нээнэ үү.');
      return;
    }
    const contractAmount = Number(job.revenue);
    if (job.revenue === null || !Number.isFinite(contractAmount) || contractAmount <= 0) {
      reportError('Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг бүртгэнэ үү.');
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = Number(form.get('amount'));
    if (!Number.isFinite(amount) || amount <= 0) {
      reportError('Төлбөрийн дүн 0-ээс их байх ёстой.');
      return;
    }
    setSaving(true);
    const { data, error: insertError } = await supabase.from('job_payments').insert({
      organization_id: job.organization_id,
      job_id: job.id,
      payment_date: String(form.get('payment_date')),
      amount,
      transaction_reference: String(form.get('transaction_reference') ?? '').trim() || null,
      description: String(form.get('description') ?? '').trim() || null,
    }).select('id').single();
    setSaving(false);
    if (insertError) reportError(insertError.message, insertError.code);
    else if (!data) reportError('Гэрээний бүрэн төлөлт хадгалагдсангүй.');
    else { formElement.reset(); await load(); }
  }

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job || !editingPayment) return;
    if (job.job_status === 'CLOSED') {
      reportError('Төлбөрийн бүртгэлийг өөрчлөхийн өмнө ажлыг дахин нээнэ үү.');
      return;
    }
    const contractAmount = Number(job.revenue);
    if (job.revenue === null || !Number.isFinite(contractAmount) || contractAmount <= 0) {
      reportError('Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг бүртгэнэ үү.');
      return;
    }
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get('amount'));
    if (!Number.isFinite(amount) || amount <= 0) {
      reportError('Төлбөрийн дүн 0-ээс их байх ёстой.');
      return;
    }
    setSaving(true);
    const { data, error: updateError } = await supabase.from('job_payments')
      .update({
        payment_date: String(form.get('payment_date')),
        amount,
        transaction_reference: String(form.get('transaction_reference') ?? '').trim() || null,
        description: String(form.get('description') ?? '').trim() || null,
      })
      .eq('id', editingPayment.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (updateError) reportError(updateError.message, updateError.code);
    else if (!data) reportError('Төлбөрийн бүртгэл хадгалагдсангүй.');
    else {
      setEditingPayment(null);
      await load();
    }
  }

  async function deletePayment(payment: Payment) {
    if (!supabase || !job || !window.confirm('Энэ төлбөрийн бүртгэлийг устгах уу?')) return;
    if (job.job_status === 'CLOSED') {
      reportError('Төлбөрийн бүртгэлийг өөрчлөхийн өмнө ажлыг дахин нээнэ үү.');
      return;
    }
    setSaving(true);
    const { data, error: deleteError } = await supabase.from('job_payments')
      .delete()
      .eq('id', payment.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (deleteError) reportError(deleteError.message, deleteError.code);
    else if (!data) reportError('Төлбөрийн бүртгэл устгагдсангүй. Танд устгах эрх байгаа эсэхийг шалгана уу.');
    else {
      if (editingPayment?.id === payment.id) setEditingPayment(null);
      await load();
    }
  }

  async function saveJobRevenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const rawRevenue = String(form.get('revenue') ?? '').trim();
    const revenue = rawRevenue === '' ? null : Number(rawRevenue);
    if (revenue !== null && (!Number.isFinite(revenue) || revenue < 0)) {
      reportError('Ажлын нийт үнийг 0-ээс багагүй тоон дүнгээр оруулна уу.');
      return;
    }

    setSaving(true);
    const { data, error: updateError } = await supabase.from('jobs')
      .update({ revenue })
      .eq('id', job.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (updateError) reportError(updateError.message, updateError.code);
    else if (!data) reportError('Ажлын нийт үнэ хадгалагдсангүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
    else {
      formElement.reset();
      await load();
    }
  }

  async function saveDocument(type: 'act' | 'invoice' | 'receipt', event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    const status = String(form.get('status'));
    let statusColumn: 'act_status' | 'invoice_status' | 'receipt_status';
    let saveError: { message: string; code?: string } | null = null;
    if (type === 'act') {
      statusColumn = 'act_status';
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
        ? await supabase.from('job_acts').update(payload).eq('id', existing).select('id').maybeSingle()
        : await supabase.from('job_acts').insert(payload).select('id').single();
      saveError = result.error;
      if (!saveError && !result.data) saveError = { message: 'Акт хадгалагдсангүй.' };
    } else if (type === 'invoice') {
      statusColumn = 'invoice_status';
      const existing = invoice?.id;
      const payload = {
        organization_id: job.organization_id,
        job_id: job.id,
        status,
        invoice_date: String(form.get('document_date') ?? '') || null,
        invoice_number: String(form.get('document_number') ?? '').trim() || null,
        description: String(form.get('description') ?? '').trim() || null,
      };
      const result = existing
        ? await supabase.from('job_invoices').update(payload).eq('id', existing).select('id').maybeSingle()
        : await supabase.from('job_invoices').insert(payload).select('id').single();
      saveError = result.error;
      if (!saveError && !result.data) saveError = { message: 'Нэхэмжлэх хадгалагдсангүй.' };
    } else {
      statusColumn = 'receipt_status';
      const existing = receipt?.id;
      const payload = {
        organization_id: job.organization_id,
        job_id: job.id,
        status,
        receipt_date: String(form.get('document_date') ?? '') || null,
        receipt_number: String(form.get('document_number') ?? '').trim() || null,
        description: String(form.get('description') ?? '').trim() || null,
      };
      const result = existing
        ? await supabase.from('job_receipts').update(payload).eq('id', existing).select('id').maybeSingle()
        : await supabase.from('job_receipts').insert(payload).select('id').single();
      saveError = result.error;
      if (!saveError && !result.data) saveError = { message: 'Баримт хадгалагдсангүй.' };
    }
    if (saveError) {
      setSaving(false);
      reportError(saveError.message, saveError.code);
      return;
    }

    const statusResult = await supabase.from('jobs')
      .update({ [statusColumn]: status })
      .eq('id', job.id)
      .select('id')
      .maybeSingle();
    setSaving(false);
    if (statusResult.error) {
      await load();
      reportError(statusResult.error.message, statusResult.error.code);
      return;
    }
    if (!statusResult.data) {
      await load();
      reportError('Баримтын төлөв шинэчлэгдсэнгүй. Танд засах эрх байгаа эсэхийг шалгана уу.');
      return;
    }
    await load();
  }

  async function approveFinalCalculation() {
    if (!supabase || !job) return;
    if (!summary) {
      reportError('Зардлын тооцоо ачаалагдаагүй байна. Дахин оролдоно уу.');
      return;
    }
    setSaving(true);
    const { error: approvalError } = await supabase.rpc('approve_job_calculation', { p_job_id: job.id });
    setSaving(false);
    if (approvalError) reportError(approvalError.message, approvalError.code);
    else await load();
  }

  async function updateSalaryPayment(worker: Worker, salaryPaid: boolean) {
    if (!supabase || job?.job_status === 'CLOSED') return;
    setSaving(true);
    const { error: updateError } = await supabase.from('job_workers')
      .update({ salary_paid: salaryPaid })
      .eq('id', worker.id);
    setSaving(false);
    if (updateError) reportError(updateError.message, updateError.code);
    else await load();
  }

  async function closeJob(reason: string) {
    if (!supabase || !job) return;
    const blockers = getCloseBlockers(job, fundingSummary, fundingLoaded);
    if (blockers.length > 0) {
      setError(`Ажил хаах боломжгүй: ${blockers.join(' ')}`);
      setErrorDetail('');
      return;
    }
    setSaving(true);
    const { data, error: rpcError } = await supabase.rpc('close_job_with_audit', {
      p_job_id: job.id,
      p_reason: reason.trim() || null,
    });
    setSaving(false);
    if (rpcError) {
      reportError(rpcError.message, rpcError.code);
      return;
    }
    const result = data as { success?: boolean; blockers?: string[] } | null;
    if (!result?.success) {
      await load();
      setError(`Ажил хаах боломжгүй: ${(result?.blockers ?? ['Нөхцөлүүдийг шалгаж чадсангүй.']).join(' · ')}`);
      setErrorDetail('');
      return;
    }
    await load();
  }

  async function reopenJob(reason: string) {
    if (!supabase) return;
    setSaving(true);
    const { error: rpcError } = await supabase.rpc('reopen_job', { p_job_id: jobId, p_reason: reason });
    setSaving(false);
    if (rpcError) reportError(rpcError.message, rpcError.code);
    else await load();
  }

  if (!jobId) return <Layout><div className="empty-state">Ажлын ID олдоогүй байна.</div></Layout>;
  if (authLoading || loading) return <Layout><div className="empty-state">Ажлын мэдээлэл ачаалж байна…</div></Layout>;
  if (!job) return <Layout><div className="empty-state">{error || 'Ажил олдсонгүй.'}{errorDetail && <details><summary>Алдааны дэлгэрэнгүй</summary><code>{errorDetail}</code></details>}</div></Layout>;

  const progress = Number(job.progress_percent) || 0;
  const paidTotal = payments.reduce((total, payment) => total + Number(payment.amount || 0), 0);
  const revenueAmount = job.revenue === null ? null : Number(job.revenue);
  const remainingBalance = revenueAmount === null ? null : Math.max(0, revenueAmount - paidTotal);
  const fullyPaid = remainingBalance === 0 && revenueAmount !== null;
  const closeBlockers = getCloseBlockers(job, fundingSummary, fundingLoaded);
  const uniqueWorkerCount = new Set(workers.map((worker) => worker.employee_id || worker.employee_name.trim().toLocaleLowerCase('mn-MN'))).size;
  const otherCosts = costItems.filter((item) => item.category === 'OTHER');
  const closeChecks = [
    { label: 'Гүйцэтгэл дууссан', complete: job.execution_status === 'COMPLETED' },
    { label: 'Бодит зардал бүртгэсэн эсвэл зардалгүйг баталсан', complete: job.final_calculation_status === 'APPROVED' },
    { label: 'Акт баталгаажсан эсвэл шаардлагагүй', complete: ['APPROVED', 'NOT_REQUIRED'].includes(job.act_status) },
    { label: 'Нэхэмжлэх илгээсэн эсвэл шаардлагагүй', complete: ['SENT', 'NOT_REQUIRED'].includes(job.invoice_status) },
    { label: 'Баримт бүртгэсэн эсвэл шаардлагагүй', complete: ['REGISTERED', 'NOT_REQUIRED'].includes(job.receipt_status) },
    { label: 'Захиалагчийн төлбөр бүрэн орсон', complete: fullyPaid },
    { label: 'Санхүүжилтийн зарцуулалтын тооцоо нийлсэн', complete: fundingLoaded && !fundingSummary.hasOpenSettlement && fundingSummary.unsettled === 0 },
  ];

  function renderDocumentSection(
    currentJob: Job,
    id: string,
    type: 'act' | 'invoice' | 'receipt',
    label: string,
    row: DocumentRow | null,
    statuses: string[],
    numberLabel: string,
  ) {
    return (
      <details className="job-workflow-section" id={id} open key={id}>
        <summary>{label}<span>{row ? statusLabels[row.status] ?? row.status : 'Бүртгэгдээгүй'}</span></summary>
        <form className="panel detail-panel document-form" onSubmit={(event) => void saveDocument(type, event)}>
          <div className="job-form-grid">
            <label>Төлөв
              <select name="status" defaultValue={row?.status ?? statuses[0]} disabled={saving || currentJob.job_status === 'CLOSED'}>
                {statuses.map((status) => <option value={status} key={status}>{statusLabels[status] ?? status}</option>)}
              </select>
            </label>
            <label>Огноо<input name="document_date" type="date" defaultValue={row?.date ?? ''} disabled={saving || currentJob.job_status === 'CLOSED'} /></label>
            <label>{numberLabel}<input name="document_number" defaultValue={row?.number ?? ''} disabled={saving || currentJob.job_status === 'CLOSED'} /></label>
            <label className="wide-field">Тайлбар<textarea name="description" rows={2} defaultValue={row?.description ?? ''} disabled={saving || currentJob.job_status === 'CLOSED'} /></label>
          </div>
          <button className="primary-button" type="submit" disabled={saving || currentJob.job_status === 'CLOSED'}>Хадгалах</button>
        </form>
      </details>
    );
  }

  const navigationItems = [
    { id: 'general', label: 'Ерөнхий', visible: true },
    { id: 'execution', label: 'Гүйцэтгэл', visible: true },
    { id: 'funding', label: 'Санхүүжилт', visible: access.canSeeFinance },
    { id: 'workers', label: 'Ажилласан хүмүүс', visible: access.canSeeFinance },
    { id: 'expenses', label: 'Зардал', visible: access.canSeeFinance },
    { id: 'act', label: 'Акт', visible: access.canManageJobs },
    { id: 'invoice', label: 'Нэхэмжлэх', visible: access.canManageJobs },
    { id: 'receipt', label: 'Баримт', visible: access.canManageJobs },
    { id: 'payments', label: 'Төлбөр', visible: access.canSeeFinance },
    { id: 'history', label: 'Түүх', visible: access.canSeeFinance },
    { id: 'closing', label: 'Хаалт', visible: access.canCloseJobs },
  ].filter((item) => item.visible);

  return (
    <Layout>
      <div className="job-detail-layout">
        <nav className="job-section-nav" aria-label="Ажлын хэсгүүд">
          <strong>Ажлын хэсгүүд</strong>
          {navigationItems.map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
        </nav>
        <main className="job-detail-main">
          <section className="job-detail-heading">
            <div>
              <p className="eyebrow">{job.display_id}</p>
              <h1>{job.name || job.work_description}</h1>
              <p>{job.location} · {job.work_date}{clientName ? ` · ${clientName}` : ''}{clientContactName ? ` · ${clientContactName}` : ''}</p>
            </div>
            <div className="job-detail-badges">
              <span className="status purple">{statusLabels[job.job_status] ?? job.job_status}</span>
              <span className={`status ${job.execution_status === 'COMPLETED' ? '' : 'orange'}`}>{statusLabels[job.execution_status] ?? job.execution_status}</span>
            </div>
          </section>
          {error && <div className="form-error" role="alert"><p>{error}</p>{errorDetail && <details><summary>Алдааны дэлгэрэнгүй</summary><code>{errorDetail}</code></details>}</div>}

          {access.canSeeFinance && (
            <section className="stat-grid job-summary">
              <article className="stat-card"><span>Нийт үнэ</span><strong>{money(job.revenue, 'Үнэ бүртгээгүй')}</strong></article>
              <article className="stat-card"><span>Бодит зардал</span><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></article>
              <article className="stat-card"><span>Ашиг</span><strong>{summary ? money(summary.profit, 'Үнэ бүртгэсний дараа') : 'Тооцоо ачаалаагүй'}</strong></article>
              <article className="stat-card"><span>Үлдэгдэл төлбөр</span><strong>{summary ? money(summary.remaining_balance, 'Үнэ бүртгэсний дараа') : 'Тооцоо ачаалаагүй'}</strong></article>
            </section>
          )}

          <div className="progress-tracker" aria-label={`Гүйцэтгэл ${progress}%`}>
            <div><span style={{ width: `${progress}%` }} /></div><strong>{progress.toFixed(0)}%</strong>
          </div>
          <div className="job-stage-grid">
            {[
              ['Бүртгэл', true],
              ['Гүйцэтгэл', job.execution_status === 'COMPLETED'],
              ['Санхүүжилт', !fundingSummary.hasOpenSettlement && fundingSummary.unsettled === 0],
              ['Ажилласан хүмүүс', workers.length > 0],
              ['Акт', ['APPROVED', 'NOT_REQUIRED'].includes(job.act_status)],
              ['Нэхэмжлэх', ['SENT', 'NOT_REQUIRED'].includes(job.invoice_status)],
              ['Баримт', ['REGISTERED', 'NOT_REQUIRED'].includes(job.receipt_status)],
              ['Төлбөр', fullyPaid],
              ['Хаалт', job.job_status === 'CLOSED'],
            ].map(([label, complete]) => <span className={complete ? 'done' : ''} key={String(label)}>{String(label)}</span>)}
          </div>

          <details className="job-workflow-section" id="general" open>
            <summary>Ерөнхий<span>{job.location}</span></summary>
            <section className="panel detail-panel">
              {access.canManageJobs && job.job_status !== 'CLOSED' && (
                <form className="job-status-form" onSubmit={(event) => void updateJobStatus(event)}>
                  <label>Ажлын төлөв
                    <select name="job_status" defaultValue={job.job_status} disabled={saving}>
                      {jobStatusOptions.map((status) => <option value={status} key={status}>{statusLabels[status] ?? status}</option>)}
                    </select>
                  </label>
                  <button className="secondary-button" type="submit" disabled={saving}>Төлөв хадгалах</button>
                </form>
              )}
              <div className="detail-grid">
                <div><small>Ажлын ID</small><strong>{job.display_id}</strong></div>
                <div><small>Байршил</small><strong>{job.location}</strong></div>
                <div><small>Огноо</small><strong>{job.work_date}</strong></div>
                <div><small>Юу хийх</small><strong>{job.work_description}</strong></div>
                <div><small>Байгууллага</small><strong>{clientName || 'Бүртгээгүй'}</strong></div>
                <div><small>Харилцах хүн</small><strong>{clientContactName || 'Бүртгээгүй'}</strong></div>
                <div><small>Ерөнхий төлөв</small><strong>{statusLabels[job.job_status] ?? job.job_status}</strong></div>
                <div><small>Гүйцэтгэл</small><strong>{statusLabels[job.execution_status] ?? job.execution_status}</strong></div>
              </div>
              {access.canManageJobs && access.canSeeFinance && (
                <form className="job-form-grid worker-form" onSubmit={(event) => void saveJobRevenue(event)}>
                  <label>Гэрээний нийт үнэ<input name="revenue" type="number" min="0" step="0.01" required disabled={saving || job.job_status === 'CLOSED'} defaultValue={job.revenue ?? ''} /></label>
                  <button className="primary-button" type="submit" disabled={saving || job.job_status === 'CLOSED'}>Нийт үнийг хадгалах</button>
                </form>
              )}
              {job.description && <p className="job-hint">{job.description}</p>}
            </section>
          </details>

          <details className="job-workflow-section" id="execution" open>
            <summary>Гүйцэтгэл<span>{statusLabels[job.execution_status] ?? job.execution_status}</span></summary>
            <section className="panel detail-panel">
              {tasks.length === 0 ? (
                <div className="empty-state">
                  <p>Ажлын төрөл сонгоогүй. Гүйцэтгэлийг гараар удирдаж болно.</p>
                  {access.canManageJobs && job.job_status !== 'CLOSED' && (
                    <button className="primary-button" type="button" onClick={() => void updateManualExecution(!job.manual_completed)} disabled={saving}>
                      {job.manual_completed ? 'Гүйцэтгэл дуусаагүй болгох' : 'Гүйцэтгэл дууссан гэж тэмдэглэх'}
                    </button>
                  )}
                  {job.manual_completed && <span className="status">Гараар дууссан</span>}
                </div>
              ) : tasks.map((task) => (
                <div className="execution-task-row" key={task.id}>
                  <div className="execution-task-title"><strong>{taskLabels[task.task_type] ?? task.task_type}</strong></div>
                  <label>Төлөв
                    <select value={task.status} disabled={saving || job.job_status === 'CLOSED'} onChange={(event) => void updateTask(task, { status: event.target.value })}>
                      <option value="NOT_STARTED">Эхлээгүй</option>
                      <option value="IN_PROGRESS">Хийгдэж байна</option>
                      <option value="COMPLETED">Дууссан</option>
                    </select>
                  </label>
                  <label>Огноо<input type="date" value={task.status_date ?? ''} disabled={saving || job.job_status === 'CLOSED'} onChange={(event) => void updateTask(task, { status_date: event.target.value || null })} /></label>
                  {task.task_type === 'TRANSPORT' && (
                    <>
                      <label>Тээврийн төлөв
                        <select value={task.transport_status ?? 'PENDING'} disabled={saving || job.job_status === 'CLOSED'} onChange={(event) => void updateTask(task, { transport_status: event.target.value })}>
                          <option value="PENDING">Хүлээгдэж байна</option>
                          <option value="DELIVERED">Хүргэсэн</option>
                          <option value="RETURN_REQUIRED">Буцаан авах шаардлагатай</option>
                          <option value="RETURNED">Буцаан авсан</option>
                          <option value="RETURN_NOT_REQUIRED">Буцаан авах шаардлагагүй</option>
                        </select>
                      </label>
                      <label className="inline-checkbox"><input type="checkbox" checked={task.requires_return} disabled={saving || job.job_status === 'CLOSED'} onChange={(event) => void updateTask(task, { requires_return: event.target.checked })} /> Буцаан авах шаардлагатай</label>
                    </>
                  )}
                  <label className="execution-task-description">Тайлбар<input defaultValue={task.description ?? ''} disabled={saving || job.job_status === 'CLOSED'} onBlur={(event) => {
                    if (event.currentTarget.value !== (task.description ?? '')) void updateTask(task, { description: event.currentTarget.value });
                  }} /></label>
                </div>
              ))}
            </section>
          </details>

          {access.canSeeFinance && (
            <>
              <details className="job-workflow-section" id="funding" open>
                <summary>Санхүүжилт<span>{fundingSummary.hasOpenSettlement ? 'Тооцоо дутуу' : 'Хяналт'}</span></summary>
                <JobFundingSection
                  jobId={job.id}
                  organizationId={job.organization_id}
                  employees={employees}
                  expenses={costItems}
                  canManageJobs={access.canManageJobs}
                  canManageFinance={access.canManageFinance}
                  closed={job.job_status === 'CLOSED'}
                  onSummaryChange={updateFundingSummary}
                  onChanged={load}
                />
              </details>

              <details className="job-workflow-section" id="workers" open>
                <summary>Ажилласан хүмүүс<span>{uniqueWorkerCount} хүн · {money(workers.reduce((sum, worker) => sum + Number(worker.total_pay ?? 0), 0))}</span></summary>
                <section className="panel detail-panel">
                  {access.canManageJobs && job.job_status !== 'CLOSED' && (
                    <form className="job-form-grid worker-form" key={editingWorker?.id ?? 'new-worker'} onSubmit={(event) => void saveWorker(event)}>
                      <label>Ажилтан
                        <select name="employee_id" value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)}>
                          <option value="">Түр ажилтан</option>
                          {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
                        </select>
                      </label>
                      {!selectedEmployeeId && <label>Ажилтны нэр<input name="employee_name" required defaultValue={editingWorker?.employee_name ?? ''} /></label>}
                      <label>Ажилласан огноо<input name="work_date" type="date" required defaultValue={editingWorker?.work_date ?? job.work_date} /></label>
                      <label>Цалинг тооцох хэлбэр
                        <select name="calculation_type" value={workerCalculationType} onChange={(event) => setWorkerCalculationType(event.target.value)}>
                          <option value="HOURLY">Цагаар</option><option value="DAILY">Өдрөөр</option><option value="FIXED">Тохиролцсон дүнгээр</option>
                        </select>
                      </label>
                      {workerCalculationType === 'HOURLY' && <>
                        <label>Ажилласан цаг<input name="worked_hours" type="number" min="0.01" step="0.25" required defaultValue={editingWorker?.worked_hours ?? ''} /></label>
                        <label>Цагийн үнэлгээ<input name="hourly_rate" type="number" min="0" step="0.01" required defaultValue={editingWorker?.hourly_rate ?? ''} /></label>
                      </>}
                      {workerCalculationType === 'DAILY' && <label>Өдрийн үнэлгээ<input name="daily_rate" type="number" min="0" step="0.01" required defaultValue={editingWorker?.daily_rate ?? ''} /></label>}
                      {workerCalculationType === 'FIXED' && <label>Тохиролцсон дүн<input name="fixed_amount" type="number" min="0" step="0.01" required defaultValue={editingWorker?.fixed_amount ?? ''} /></label>}
                      <label>Гүйцэтгэсэн үүрэг<input name="role_description" defaultValue={editingWorker?.role_description ?? ''} /></label>
                      <label className="wide-field">Тайлбар<input name="description" defaultValue={editingWorker?.description ?? ''} /></label>
                      <div className="row-actions wide-field">
                        <button className="primary-button" type="submit" disabled={saving}>{editingWorker ? 'Ажилтны мэдээлэл хадгалах' : 'Ажилласан хүн нэмэх'}</button>
                        {editingWorker && <button className="secondary-button" type="button" disabled={saving} onClick={() => { setEditingWorker(null); setSelectedEmployeeId(''); }}>Болих</button>}
                      </div>
                    </form>
                  )}
                  {workers.length === 0 ? <div className="empty-state">Ажилласан хүн бүртгээгүй байна.</div> : workers.map((worker) => (
                    <div className="task-row finance-item-row" key={worker.id}>
                      <div><strong>{worker.employee_name}</strong><small>{worker.role_description || 'Үүрэг бүртгэгдээгүй'} · {worker.work_date} · {worker.calculation_type === 'HOURLY' ? `${worker.worked_hours ?? 0} цаг` : worker.calculation_type === 'DAILY' ? 'Өдрөөр' : 'Тохиролцсон дүнгээр'}</small></div>
                      <strong>{money(worker.total_pay)}</strong>
                      <span className={`status ${worker.salary_paid ? '' : 'orange'}`}>{worker.salary_paid ? `Олгосон${worker.salary_paid_at ? ` · ${new Date(worker.salary_paid_at).toLocaleDateString('mn-MN')}` : ''}` : 'Тооцсон · Олгоогүй'}</span>
                      <div className="row-actions">
                        {access.canManageFinance && job.job_status !== 'CLOSED' && <button className="secondary-button" type="button" disabled={saving} onClick={() => void updateSalaryPayment(worker, !worker.salary_paid)}>{worker.salary_paid ? 'Олголтыг буцаах' : 'Цалин олгосон'}</button>}
                        {access.canManageJobs && job.job_status !== 'CLOSED' && <>
                          <button className="secondary-button" type="button" disabled={saving} onClick={() => { setEditingWorker(worker); setSelectedEmployeeId(worker.employee_id ?? ''); setWorkerCalculationType(worker.calculation_type); }}>Засах</button>
                          <button className="secondary-button" type="button" disabled={saving} onClick={() => void deleteWorker(worker)}>Устгах</button>
                        </>}
                      </div>
                    </div>
                  ))}
                </section>
              </details>

              <details className="job-workflow-section" id="expenses" open>
                <summary>Бодит зардал<span>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</span></summary>
                <section className="panel detail-panel">
                  <div className="detail-grid expense-summary-grid">
                    <div><small>Материал</small><strong>{summary ? money(summary.material_cost) : 'Тодорхойгүй'}</strong></div>
                    <div><small>Ажиллах хүч</small><strong>{summary ? money(summary.labor_cost) : 'Тодорхойгүй'}</strong></div>
                    <div><small>Тээвэр</small><strong>{summary ? money(summary.transport_cost) : 'Тодорхойгүй'}</strong></div>
                    <div><small>Бусад</small><strong>{summary ? money(summary.other_cost) : 'Тодорхойгүй'}</strong></div>
                    <div><small>Нийт бодит зардал</small><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></div>
                    <div><small>Зардлын баталгаажуулалт</small><strong>{statusLabels[job.final_calculation_status] ?? job.final_calculation_status}</strong></div>
                  </div>
                  {access.canManageJobs && job.job_status !== 'CLOSED' && (
                    <>
                      <form className="job-form-grid worker-form" key={editingMaterial?.id ?? 'new-material'} onSubmit={saveMaterial}>
                        <h3 className="wide-field">Материал</h3>
                        <label>Материалын нэр<input name="name" required defaultValue={editingMaterial?.name ?? ''} /></label>
                        <label>Нэгж үнэ<input name="unit_price" type="number" min="0" step="0.01" required defaultValue={editingMaterial?.unit_price ?? ''} /></label>
                        <label>Тоо хэмжээ<input name="quantity" type="number" min="0.001" step="0.001" required defaultValue={editingMaterial?.quantity ?? ''} /></label>
                        {editingMaterial && <label>Төлөв<select name="status" defaultValue={editingMaterial.status}><option value="NOT_STARTED">Эхлээгүй</option><option value="IN_PROGRESS">Хийгдэж байна</option><option value="COMPLETED">Дууссан</option></select></label>}
                        <div className="row-actions wide-field">
                          <button className="primary-button" type="submit" disabled={saving}>{editingMaterial ? 'Материал хадгалах' : 'Материал нэмэх'}</button>
                          {editingMaterial && <button className="secondary-button" type="button" disabled={saving} onClick={() => setEditingMaterial(null)}>Болих</button>}
                        </div>
                      </form>
                    </>
                  )}
                  {materials.length === 0 ? <div className="empty-state">Материалын зардал бүртгээгүй байна.</div> : materials.map((material) => (
                    <div className="task-row finance-item-row" key={material.id}>
                      <div><strong>{material.name}</strong><small>{money(material.unit_price)} × {material.quantity}</small></div>
                      <span>{statusLabels[material.status] ?? material.status}</span>
                      <strong>{money(material.total_cost)}</strong>
                      {access.canManageJobs && job.job_status !== 'CLOSED' && <div className="row-actions">
                        <button className="secondary-button" type="button" onClick={() => setEditingMaterial(material)} disabled={saving}>Засах</button>
                        <button className="secondary-button" type="button" onClick={() => void deleteMaterial(material)} disabled={saving}>Устгах</button>
                      </div>}
                    </div>
                  ))}
                  {access.canManageJobs && job.job_status !== 'CLOSED' && (
                    <>
                      <form className="job-form-grid worker-form" key={editingTransportCost?.id ?? 'new-transport-cost'} onSubmit={saveTransportCost}>
                        <h3 className="wide-field">Тээврийн зардал</h3>
                        <label>Дүн<input name="amount" type="number" min="0.01" step="0.01" required defaultValue={editingTransportCost?.amount ?? ''} /></label>
                        <label>Тайлбар<input name="description" defaultValue={editingTransportCost?.description ?? ''} /></label>
                        <div className="row-actions wide-field">
                          <button className="primary-button" type="submit" disabled={saving}>{editingTransportCost ? 'Тээврийн зардал хадгалах' : 'Тээврийн зардал нэмэх'}</button>
                          {editingTransportCost && <button className="secondary-button" type="button" onClick={() => setEditingTransportCost(null)} disabled={saving}>Болих</button>}
                        </div>
                      </form>
                      {transportCosts.map((item) => <div className="task-row transport-cost-row" key={item.id}>
                        <div><strong>{item.description || 'Тээврийн зардал'}</strong><small>Бодит зардал</small></div>
                        <strong>{money(item.amount)}</strong>
                        <div className="row-actions">
                          <button className="secondary-button" type="button" onClick={() => setEditingTransportCost(item)} disabled={saving}>Засах</button>
                          <button className="secondary-button" type="button" onClick={() => void deleteTransportCost(item)} disabled={saving}>Устгах</button>
                        </div>
                      </div>)}
                      <form className="job-form-grid worker-form" key={editingOtherCost?.id ?? 'new-other-cost'} onSubmit={saveOtherCost}>
                        <h3 className="wide-field">Бусад зардал</h3>
                        <label>Дүн<input name="amount" type="number" min="0.01" step="0.01" required defaultValue={editingOtherCost?.amount ?? ''} /></label>
                        <label>Тайлбар<input name="description" required defaultValue={editingOtherCost?.description ?? ''} /></label>
                        <div className="row-actions wide-field">
                          <button className="primary-button" type="submit" disabled={saving}>{editingOtherCost ? 'Бусад зардал хадгалах' : 'Бусад зардал нэмэх'}</button>
                          {editingOtherCost && <button className="secondary-button" type="button" onClick={() => setEditingOtherCost(null)} disabled={saving}>Болих</button>}
                        </div>
                      </form>
                      {otherCosts.map((item) => <div className="task-row transport-cost-row" key={item.id}>
                        <div><strong>{item.description || 'Бусад зардал'}</strong><small>Бодит зардал</small></div>
                        <strong>{money(item.amount)}</strong>
                        <div className="row-actions">
                          <button className="secondary-button" type="button" onClick={() => setEditingOtherCost(item)} disabled={saving}>Засах</button>
                          <button className="secondary-button" type="button" onClick={() => void deleteOtherCost(item)} disabled={saving}>Устгах</button>
                        </div>
                      </div>)}
                      <button className="primary-button" type="button" onClick={() => void approveFinalCalculation()} disabled={saving || job.final_calculation_status === 'APPROVED'}>
                        Бодит зардлыг батлах
                      </button>
                      <p className="job-hint">Энэ нь одоогийн бодит зардал эсвэл зардалгүй гэдгийг батална. Санхүүжилтийн шилжүүлэг хийхгүй.</p>
                    </>
                  )}
                </section>
              </details>

              {access.canManageJobs && renderDocumentSection(job, 'act', 'act', 'Акт', act, ['PENDING','APPROVED','NOT_REQUIRED'], 'Актын дугаар')}
              {access.canManageJobs && renderDocumentSection(job, 'invoice', 'invoice', 'Нэхэмжлэх', invoice, ['NOT_SENT','SENT','NOT_REQUIRED'], 'Нэхэмжлэхийн дугаар')}
              {access.canManageJobs && renderDocumentSection(job, 'receipt', 'receipt', 'Баримт', receipt, ['NOT_REGISTERED','REGISTERED','NOT_REQUIRED'], 'Баримтын дугаар')}

              <details className="job-workflow-section" id="payments" open>
                <summary>Төлбөр<span>{paymentStatusLabel(job)}</span></summary>
                <section className="panel detail-panel">
                  <div className="payment-summary">
                    <span>Нийт үнэ<strong>{money(job.revenue, 'Үнэ бүртгээгүй')}</strong></span>
                    <span>Төлсөн<strong>{money(paidTotal)}</strong></span>
                    <span>Үлдэгдэл<strong>{money(remainingBalance)}</strong></span>
                    <span>Төлөв<strong>{paymentStatusLabel(job)}</strong></span>
                  </div>
                  {job.revenue === null && <p className="job-warning">Төлбөр бүртгэхээс өмнө гэрээний нийт үнийг бүртгэнэ.</p>}
                  {access.canManageFinance && job.job_status !== 'CLOSED' && remainingBalance !== null && remainingBalance > 0 && !editingPayment && (
                    <form className="job-form-grid worker-form" onSubmit={addPayment}>
                      <label>Орсон дүн<input name="amount" type="number" min="0.01" max={remainingBalance} step="0.01" required /></label>
                      <label>Төлбөр орсон огноо<input name="payment_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
                      <label>Гүйлгээний дугаар<input name="transaction_reference" /></label>
                      <label className="wide-field">Тайлбар<input name="description" /></label>
                      <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : 'Төлбөр бүртгэх'}</button>
                    </form>
                  )}
                  {editingPayment && access.canManageFinance && (
                    <form className="job-form-grid worker-form" key={editingPayment.id} onSubmit={savePayment}>
                      <h3 className="wide-field">Төлбөр засах</h3>
                      <label>Дүн<input name="amount" type="number" min="0.01" max={revenueAmount === null ? undefined : revenueAmount - (paidTotal - Number(editingPayment.amount))} step="0.01" required defaultValue={editingPayment.amount} /></label>
                      <label>Төлбөр орсон огноо<input name="payment_date" type="date" required defaultValue={editingPayment.payment_date} /></label>
                      <label>Гүйлгээний дугаар<input name="transaction_reference" defaultValue={editingPayment.transaction_reference ?? ''} /></label>
                      <label className="wide-field">Тайлбар<input name="description" defaultValue={editingPayment.description ?? ''} /></label>
                      <div className="row-actions wide-field">
                        <button className="primary-button" type="submit" disabled={saving || job.job_status === 'CLOSED'}>Төлбөр хадгалах</button>
                        <button className="secondary-button" type="button" onClick={() => setEditingPayment(null)} disabled={saving}>Болих</button>
                      </div>
                    </form>
                  )}
                  {payments.length === 0 ? <div className="empty-state">Төлбөрийн бүртгэл алга байна.</div> : payments.map((payment) => (
                    <div className="task-row payment-row" key={payment.id}>
                      <div><strong>{money(payment.amount)}</strong><small>{payment.payment_date} · {payment.transaction_reference || 'Гүйлгээний дугааргүй'}</small></div>
                      <span>{payment.description || ''}</span>
                      {access.canManageFinance && job.job_status !== 'CLOSED' && <div className="row-actions">
                        <button className="secondary-button" type="button" onClick={() => setEditingPayment(payment)} disabled={saving}>Засах</button>
                        <button className="secondary-button" type="button" onClick={() => void deletePayment(payment)} disabled={saving}>Устгах</button>
                      </div>}
                    </div>
                  ))}
                </section>
              </details>

              <details className="job-workflow-section" id="history" open>
                <summary>Өөрчлөлтийн түүх<span>{auditEvents.length + history.length} үйлдэл</span></summary>
                <section className="panel detail-panel">
                  {auditEvents.length === 0 && history.length === 0 ? <div className="empty-state">Өөрчлөлтийн түүх алга байна.</div> : (
                    <>
                      {auditEvents.map((event) => (
                        <article className="audit-event-row" key={event.id}>
                          <div><strong>{event.action}</strong><small>{event.actor_name || (event.actor_id ? `Хэрэглэгч ${event.actor_id.slice(0, 8)}` : 'Систем')} · {new Date(event.occurred_at).toLocaleString('mn-MN')}</small>
                            {event.notes && <small>{event.notes}</small>}
                            {(event.previous_value || event.new_value) && <details><summary>Өмнөх / шинэ утга</summary><pre>{JSON.stringify({ өмнөх: event.previous_value, шинэ: event.new_value }, null, 2)}</pre></details>}
                          </div>
                        </article>
                      ))}
                      {history.map((row) => (
                        <article className="audit-event-row" key={row.id}>
                          <div>
                            <strong>{historyEventLabels[row.to_status]
                              ? historyEventLabels[row.to_status]
                              : row.from_status ? `${historyStatusLabel(row.from_status)} → ${historyStatusLabel(row.to_status)}` : `Анхны төлөв: ${historyStatusLabel(row.to_status)}`}</strong>
                            {row.reason && <small>Дэлгэрэнгүй: {row.reason}</small>}
                            <small>{row.changed_by ? `Хэрэглэгч ${row.changed_by.slice(0, 8)} · ` : ''}{new Date(row.created_at).toLocaleString('mn-MN')}</small>
                          </div>
                        </article>
                      ))}
                    </>
                  )}
                </section>
              </details>
            </>
          )}

          {access.canCloseJobs && (
            <details className="job-workflow-section" id="closing" open>
              <summary>Ажил хаах<span>{job.job_status === 'CLOSED' ? 'Хаагдсан' : `${closeBlockers.length} нөхцөл дутуу`}</span></summary>
              <section className="panel detail-panel">
                {job.job_status === 'CLOSED' ? (
                  <>
                    <div className="detail-grid">
                      <div><small>Хаасан огноо</small><strong>{job.closed_at ? new Date(job.closed_at).toLocaleString('mn-MN') : 'Бүртгэлгүй'}</strong></div>
                      <div><small>Хаасан хэрэглэгч</small><strong>{job.closed_by || 'Бүртгэлгүй'}</strong></div>
                      <div><small>Хаалтын тайлбар</small><strong>{job.close_reason || 'Тайлбаргүй'}</strong></div>
                    </div>
                    {access.canCloseJobs && (
                      <form className="job-form-grid" onSubmit={(event) => { event.preventDefault(); void reopenJob(String(new FormData(event.currentTarget).get('reason') ?? '')); }}>
                        <label className="wide-field">Дахин нээх шалтгаан<input name="reason" required /></label>
                        <button className="secondary-button" type="submit" disabled={saving}>Ажил дахин нээх</button>
                      </form>
                    )}
                  </>
                ) : (
                  <>
                    <div className="closure-checklist">
                      {closeChecks.map((check) => <div className={check.complete ? 'complete' : 'incomplete'} key={check.label}>
                        <span aria-hidden="true">{check.complete ? '✓' : '!'}</span><strong>{check.label}</strong>
                      </div>)}
                    </div>
                    <div className="funding-close-summary">
                      <span>Шилжүүлсэн: <strong>{money(fundingSummary.transferred)}</strong></span>
                      <span>Зарцуулсан: <strong>{money(fundingSummary.allocated)}</strong></span>
                      <span>Буцаасан: <strong>{money(fundingSummary.returned)}</strong></span>
                      <span>Тооцооны үлдэгдэл: <strong>{money(fundingSummary.unsettled)}</strong></span>
                    </div>
                    {fundingSummary.hasOpenSettlement && <p className="job-warning">Санхүүжилтийн тооцоо дутуу байна. Ажил хаахаас өмнө санхүүгийн эрхтэй хэрэглэгч тооцоо нийлнэ.</p>}
                    <p className="job-hint"><strong>Хаахад дутуу:</strong> {closeBlockers.length ? closeBlockers.join(' ') : 'Бүх нөхцөл биелсэн.'}</p>
                    <form className="job-form-grid" onSubmit={(event) => { event.preventDefault(); void closeJob(String(new FormData(event.currentTarget).get('close_reason') ?? '')); }}>
                      <label className="wide-field">Хаалтын тайлбар<input name="close_reason" /></label>
                      <button className="primary-button" type="submit" disabled={saving || closeBlockers.length > 0}>Ажил хаах</button>
                    </form>
                  </>
                )}
              </section>
            </details>
          )}
        </main>
      </div>
    </Layout>
  );
}
