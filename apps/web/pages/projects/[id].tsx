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
type CostItem = { id: string; category: string; amount: number | string; description: string | null; is_estimated: boolean; created_at: string };
type Payment = { id: string; payment_date: string; amount: number | string; transaction_reference: string | null; description: string | null };
type DocumentRow = { id: string; status: string; date: string | null; number: string | null; amount: number | string | null; description: string | null };
type HistoryRow = { id: string; from_status: string | null; to_status: string; reason: string | null; created_at: string };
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
  if (message.includes('JOB_PAYMENT_MUST_MATCH_REVENUE')) return 'Зөвхөн гэрээний нийт үнэтэй тэнцүү дүнг бүрэн хүлээн авсны дараа бүртгэнэ.';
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

function getCloseBlockers(job: Job) {
  const blockers: string[] = [];
  if (job.execution_status !== 'COMPLETED') blockers.push('Гүйцэтгэл дуусаагүй байна.');
  if (job.final_calculation_status !== 'APPROVED') blockers.push('Зардлын эцсийн тооцоог батлаагүй байна.');
  if (!['APPROVED', 'NOT_REQUIRED'].includes(job.act_status)) blockers.push('Акт батлагдаагүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (!['SENT', 'NOT_REQUIRED'].includes(job.invoice_status)) blockers.push('Нэхэмжлэх илгээгдээгүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (!['REGISTERED', 'NOT_REQUIRED'].includes(job.receipt_status)) blockers.push('Баримт бүртгэгдээгүй эсвэл шаардлагагүй гэж тэмдэглэгдээгүй байна.');
  if (job.revenue !== null && !['PAID', 'PARTIALLY_PAID'].includes(job.payment_status)) {
    blockers.push('Захиалагчаас төлбөр хүлээн аваагүй байна.');
  }
  return blockers;
}

function getCloseWarnings(job: Job) {
  if (job.revenue === null) {
    return ['Нийт үнэ бүртгээгүй тул ашиг болон захиалагчаас авах төлбөрийн үлдэгдлийг тооцох боломжгүй.'];
  }
  if (job.payment_status === 'PARTIALLY_PAID') {
    return ['Захиалагчаас авах төлбөр хэсэгчлэн хүлээн авсан; үлдэгдэлтэй ажлыг хаана.'];
  }
  return [];
}

export default function JobDetailPage() {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const jobId = typeof router.query.id === 'string' ? router.query.id : '';
  const [job, setJob] = useState<Job | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [transportCosts, setTransportCosts] = useState<CostItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [act, setAct] = useState<DocumentRow | null>(null);
  const [invoice, setInvoice] = useState<DocumentRow | null>(null);
  const [receipt, setReceipt] = useState<DocumentRow | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [tab, setTab] = useState('general');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [workerCalculationType, setWorkerCalculationType] = useState('HOURLY');
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [editingTransportCost, setEditingTransportCost] = useState<CostItem | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  function reportError(message: string, code?: string) {
    setError(friendlyError(message, code));
    setErrorDetail(message);
  }

  async function load() {
    if (!jobId) return;
    if (!supabase) {
      reportError('Supabase тохиргоо хийгдээгүй байна.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setErrorDetail('');
    const [jobResult, taskResult, workerResult, materialResult, transportCostResult, paymentResult, summaryResult, historyResult] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', jobId).maybeSingle(),
      supabase.from('job_tasks').select('*').eq('job_id', jobId).order('task_type'),
      supabase.from('job_workers').select('*').eq('job_id', jobId).order('work_date'),
      supabase.from('job_materials').select('*').eq('job_id', jobId).order('created_at'),
      supabase.from('job_cost_items').select('id, category, amount, description, is_estimated, created_at').eq('job_id', jobId).eq('category', 'TRANSPORT').order('created_at'),
      supabase.from('job_payments').select('*').eq('job_id', jobId).order('payment_date'),
      supabase.rpc('job_financial_summary', { p_job_id: jobId }),
      supabase.from('job_status_history').select('*').eq('job_id', jobId).order('created_at', { ascending: false }),
    ]);
    if (jobResult.error) {
      reportError(jobResult.error.message, jobResult.error.code);
      setLoading(false);
      return;
    }
    if (!jobResult.data) {
      setJob(null);
      setLoading(false);
      return;
    }

    const [employeeResult, actResult, invoiceResult, receiptResult] = await Promise.all([
      supabase.from('employees').select('id, name').eq('organization_id', jobResult.data.organization_id).eq('active', true).order('name'),
      supabase.from('job_acts').select('*').eq('job_id', jobId).maybeSingle(),
      supabase.from('job_invoices').select('*').eq('job_id', jobId).maybeSingle(),
      supabase.from('job_receipts').select('*').eq('job_id', jobId).maybeSingle(),
    ]);
    const queryError = [taskResult, workerResult, materialResult, transportCostResult, paymentResult, summaryResult, historyResult, employeeResult, actResult, invoiceResult, receiptResult]
      .find((result) => result.error)?.error;
    if (queryError) {
      reportError(queryError.message, queryError.code);
      setLoading(false);
      return;
    }

    setJob(jobResult.data as Job);
    setTasks((taskResult.data ?? []) as Task[]);
    setWorkers((workerResult.data ?? []) as Worker[]);
    setMaterials((materialResult.data ?? []) as Material[]);
    setTransportCosts((transportCostResult.data ?? []) as CostItem[]);
    setPayments((paymentResult.data ?? []) as Payment[]);
    setEmployees((employeeResult.data ?? []) as Employee[]);
    const summaryRows = Array.isArray(summaryResult.data) ? summaryResult.data : [];
    setSummary(summaryRows[0] ? summaryRows[0] as FinancialSummary : null);
    setHistory((historyResult.data ?? []) as HistoryRow[]);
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
    const { data, error: updateError } = await supabase.from('job_tasks')
      .update({ status: nextStatus, transport_status: transportStatus })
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

  async function addWorker(event: FormEvent<HTMLFormElement>) {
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
    const { error: insertError } = await supabase.from('job_workers').insert(payload);
    setSaving(false);
    if (insertError) reportError(insertError.message, insertError.code);
    else {
      formElement.reset();
      setSelectedEmployeeId('');
      setWorkerCalculationType('HOURLY');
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

  async function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !job) return;
    if (job.job_status === 'CLOSED') {
      reportError('Төлбөрийн бүртгэлийг өөрчлөхийн өмнө ажлыг дахин нээнэ үү.');
      return;
    }
    const amount = Number(job.revenue);
    if (job.revenue === null || !Number.isFinite(amount) || amount <= 0) {
      reportError('Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг бүртгэнэ үү.');
      return;
    }
    if (payments.length > 0) {
      reportError('Өмнөх төлбөрийн мөрийг засах эсвэл устгаад, дараа нь бүрэн төлөлтийг бүртгэнэ үү.');
      return;
    }
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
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
    const amount = Number(job.revenue);
    if (job.revenue === null || !Number.isFinite(amount) || amount <= 0) {
      reportError('Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг бүртгэнэ үү.');
      return;
    }
    if (payments.length > 1) {
      reportError('Нэг бүрэн төлөлтийн мөр үлдээхийн тулд бусад хуучин мөрийг эхлээд устгана уу.');
      return;
    }
    const form = new FormData(event.currentTarget);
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
        act_number: act?.number ?? null,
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
        invoice_number: invoice?.number ?? null,
        amount: form.get('amount') ? Number(form.get('amount')) : null,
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
        receipt_number: receipt?.number ?? null,
        amount: form.get('amount') ? Number(form.get('amount')) : null,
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

  async function closeJob() {
    if (!supabase || !job) return;
    const blockers = getCloseBlockers(job);
    if (blockers.length > 0) {
      setError(`Ажил хаах боломжгүй: ${blockers.join(' ')}`);
      setErrorDetail('');
      return;
    }
    const warnings = getCloseWarnings(job);
    if (warnings.length > 0 && !window.confirm(`${warnings.join('\n')}\n\nАжил хаах уу?`)) return;
    setSaving(true);
    const { error: rpcError } = await supabase.rpc('close_job', { p_job_id: job.id });
    setSaving(false);
    if (rpcError) {
      if (rpcError.message.includes('JOB_CLOSE_REQUIREMENTS_NOT_MET')) await load();
      reportError(rpcError.message, rpcError.code);
    }
    else await load();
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
  if (loading) return <Layout><div className="empty-state">Ажлын мэдээлэл ачаалж байна…</div></Layout>;
  if (!job) return <Layout><div className="empty-state">{error || 'Ажил олдсонгүй.'}{errorDetail && <details><summary>Алдааны дэлгэрэнгүй</summary><code>{errorDetail}</code></details>}</div></Layout>;

  const progress = Number(job.progress_percent) || 0;
  const closeBlockers = getCloseBlockers(job);
  const closeWarnings = getCloseWarnings(job);
  const paidTotal = payments.reduce((total, payment) => total + Number(payment.amount || 0), 0);
  const revenueAmount = job.revenue === null ? null : Number(job.revenue);
  const fullContractPaymentRecorded = revenueAmount !== null
    && payments.length === 1
    && Number(payments[0].amount) === revenueAmount;
  return (
    <Layout>
      <section className="job-detail-heading">
        <div><p className="eyebrow">{job.display_id}</p><h1>{job.name || job.work_description}</h1><p>{job.location} · {job.work_date}</p></div>
        <div className="job-detail-badges"><span className="status purple">{statusLabels[job.job_status] ?? job.job_status}</span><span className={`status ${job.execution_status === 'COMPLETED' ? '' : 'orange'}`}>{statusLabels[job.execution_status] ?? job.execution_status}</span></div>
      </section>
      {error && <div className="form-error" role="alert"><p>{error}</p>{errorDetail && <details><summary>Алдааны дэлгэрэнгүй</summary><code>{errorDetail}</code></details>}</div>}
      <section className="stat-grid job-summary">
        <article className="stat-card"><span>Ажлын нийт үнэ</span><strong>{money(job.revenue, 'Үнэ бүртгээгүй')}</strong></article>
        <article className="stat-card"><span>Бодит зардал</span><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></article>
        <article className="stat-card"><span>Ашиг</span><strong>{summary ? money(summary.profit, 'Үнэ бүртгэсний дараа') : 'Тооцоо ачаалаагүй'}</strong></article>
        <article className="stat-card"><span>Үлдэгдэл</span><strong>{summary ? money(summary.remaining_balance, 'Үнэ бүртгэсний дараа') : 'Тооцоо ачаалаагүй'}</strong></article>
      </section>
      {job.revenue === null && <p className="job-hint">Ажлын нийт үнэ бүртгээгүй байна. “Үнийн тооцоо” хэсэгт гэрээгээр тохирсон нийт үнийг оруулна уу. Нийт дүн танай байгууллагын дансанд бүрэн орсны дараа “Захиалагчийн төлбөр” хэсэгт бүртгэнэ.</p>}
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
      {job.job_status !== 'CLOSED' && closeBlockers.length > 0 && (
        <p className="job-hint"><strong>Хаахад дутуу:</strong> {closeBlockers.join(' ')}</p>
      )}
      {job.job_status !== 'CLOSED' && closeWarnings.length > 0 && (
        <p className="job-warning"><strong>Анхааруулга:</strong> {closeWarnings.join(' ')}</p>
      )}
      <div className="progress-tracker" aria-label={`Гүйцэтгэл ${progress}%`}>
        <div><span style={{ width: `${progress}%` }} /></div><strong>{progress.toFixed(0)}%</strong>
      </div>
      <nav className="detail-tabs" aria-label="Ажлын дэлгэрэнгүй">
        {[
          ['general','Ерөнхий'], ['execution','Гүйцэтгэл'], ['workers','Ажилласан хүмүүс'],
          ['finance','Үнийн тооцоо'], ['documents','Акт / Нэхэмжлэх / Баримт'],
          ['payments','Захиалагчийн төлбөр'], ['history','Өөрчлөлтийн түүх'],
        ].map(([key,label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}
      </nav>

      {tab === 'general' && (
        <section className="panel detail-panel">
          <form className="job-status-form" onSubmit={(event) => void updateJobStatus(event)}>
            <label>Ажлын төлөв
              {job.job_status === 'CLOSED'
                ? <strong>{statusLabels[job.job_status]}</strong>
                : <select name="job_status" defaultValue={job.job_status} disabled={saving}>
                  {jobStatusOptions.map((status) => <option value={status} key={status}>{statusLabels[status] ?? status}</option>)}
                </select>}
            </label>
            {job.job_status !== 'CLOSED' && <button className="secondary-button" type="submit" disabled={saving}>Төлөв хадгалах</button>}
          </form>
          <div className="detail-grid">
            <div><small>Ажлын ID</small><strong>{job.display_id}</strong></div>
            <div><small>Хаана</small><strong>{job.location}</strong></div>
            <div><small>Огноо</small><strong>{job.work_date}</strong></div>
            <div><small>Юу хийх</small><strong>{job.work_description}</strong></div>
            <div><small>Гүйцэтгэлийн төлөв</small><strong>{statusLabels[job.execution_status] ?? job.execution_status}</strong></div>
            <div><small>Захиалагчийн төлбөрийн төлөв</small><strong>{paymentStatusLabel(job)}</strong></div>
          </div>
        </section>
      )}
      {tab === 'execution' && (
        <section className="panel detail-panel">
          {tasks.length === 0 ? <div className="empty-state">Дэд ажил сонгоогүй байна. Ажил эхлэхэд тасалбар үүсээгүй.</div> : tasks.map((task) => (
            <div className="task-row" key={task.id}>
              <div><strong>{taskLabels[task.task_type] ?? task.task_type}</strong>{task.description && <small>{task.description}</small>}</div>
              {task.task_type === 'TRANSPORT' && <span>{statusLabels[task.transport_status ?? 'PENDING']}</span>}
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
            <label>Ажилтан<select name="employee_id" value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)}><option value="">Түр ажилтан</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}</select></label>
            {!selectedEmployeeId && <label>Ажилтны нэр<input name="employee_name" required /></label>}
            <label>Ажилласан огноо<input name="work_date" type="date" required defaultValue={job.work_date} /></label>
            <label>Цалинг тооцох хэлбэр<select name="calculation_type" value={workerCalculationType} onChange={(event) => setWorkerCalculationType(event.target.value)}><option value="HOURLY">Цагаар</option><option value="DAILY">Өдрөөр</option><option value="FIXED">Тохирсон дүнгээр</option></select></label>
            {workerCalculationType === 'HOURLY' && <>
              <label>Ажилласан цаг<input name="worked_hours" type="number" min="0.01" step="0.25" required /></label>
              <label>Цагийн үнэлгээ<input name="hourly_rate" type="number" min="0" step="0.01" required /></label>
            </>}
            {workerCalculationType === 'DAILY' && <label>Өдрийн үнэлгээ<input name="daily_rate" type="number" min="0" step="0.01" required /></label>}
            {workerCalculationType === 'FIXED' && <label>Тохирсон дүн<input name="fixed_amount" type="number" min="0" step="0.01" required /></label>}
            <details className="worker-optional-fields wide-field">
              <summary>Нэмэлт — үүрэг, тайлбар</summary>
              <div className="job-form-grid">
                <label>Гүйцэтгэсэн үүрэг<input name="role_description" /></label>
                <label>Тайлбар<input name="description" /></label>
              </div>
            </details>
            <button className="primary-button" type="submit" disabled={saving}>Ажилласан хүн нэмэх</button>
          </form>
          {workers.length === 0 ? <div className="empty-state">Ажилласан хүн бүртгээгүй байна.</div> : workers.map((worker) => (
            <div className="task-row" key={worker.id}><div><strong>{worker.employee_name}</strong><small>{worker.role_description || 'Үүрэг бүртгэгдээгүй'} · {worker.work_date}</small></div><span>{money(worker.total_pay)}</span></div>
          ))}
        </section>
      )}
      {tab === 'finance' && (
        <section className="panel detail-panel">
          <h2>Ажлын нийт үнэ</h2>
          <p className="job-hint">Энд гэрээгээр тохирсон ажлын нийт үнийг оруулна. Нийт дүн танай байгууллагын дансанд бүрэн орсны дараа “Захиалагчийн төлбөр” хэсэгт нэг удаа бүртгэнэ.</p>
          <form className="job-form-grid worker-form" onSubmit={saveJobRevenue}>
            <label>Гэрээний нийт үнэ<input name="revenue" type="number" min="0" step="0.01" required disabled={saving || job.job_status === 'CLOSED'} defaultValue={job.revenue ?? ''} /></label>
            <div className="row-actions">
              <button className="primary-button" type="submit" disabled={saving || job.job_status === 'CLOSED'}>{saving ? 'Хадгалж байна…' : 'Нийт үнийг хадгалах'}</button>
            </div>
          </form>
          {job.job_status === 'CLOSED' && <p className="job-hint">Үнэ өөрчлөхийн өмнө ажлыг дахин нээнэ үү.</p>}
          <div className="detail-grid">
            <div><small>Материалын зардал</small><strong>{summary ? money(summary.material_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Ажиллах хүч</small><strong>{summary ? money(summary.labor_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Тээвэр</small><strong>{summary ? money(summary.transport_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Бусад</small><strong>{summary ? money(summary.other_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Бодит зардал</small><strong>{summary ? money(summary.actual_cost) : 'Тодорхойгүй'}</strong></div>
            <div><small>Эцсийн тооцоо</small><strong>{statusLabels[job.final_calculation_status] ?? job.final_calculation_status}</strong></div>
          </div>
          <form className="job-form-grid worker-form" key={editingMaterial?.id ?? 'new-material'} onSubmit={saveMaterial}>
            <label>Материалын нэр<input name="name" required defaultValue={editingMaterial?.name ?? ''} /></label>
            <label>Нэгж үнэ<input name="unit_price" type="number" min="0" step="0.01" required defaultValue={editingMaterial?.unit_price ?? ''} /></label>
            <label>Тоо хэмжээ<input name="quantity" type="number" min="0" step="0.001" required defaultValue={editingMaterial?.quantity ?? ''} /></label>
            {editingMaterial && <label>Төлөв<select name="status" defaultValue={editingMaterial.status}><option value="NOT_STARTED">Эхлээгүй</option><option value="IN_PROGRESS">Хийгдэж байна</option><option value="COMPLETED">Дууссан</option></select></label>}
            <div className="row-actions">
              <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingMaterial ? 'Материал хадгалах' : 'Материал нэмэх'}</button>
              {editingMaterial && <button className="secondary-button" type="button" onClick={() => setEditingMaterial(null)} disabled={saving}>Болих</button>}
            </div>
          </form>
          {materials.length === 0 ? <div className="empty-state">Материалын бүртгэл алга байна.</div> : materials.map((material) => (
            <div className="task-row finance-item-row" key={material.id}>
              <div><strong>{material.name}</strong><small>{money(material.unit_price)} × {material.quantity}</small></div>
              <span>{statusLabels[material.status] ?? material.status}</span>
              <strong>{money(material.total_cost)}</strong>
              <div className="row-actions">
                <button className="secondary-button" type="button" onClick={() => setEditingMaterial(material)} disabled={saving}>Засах</button>
                <button className="secondary-button" type="button" onClick={() => void deleteMaterial(material)} disabled={saving}>Устгах</button>
              </div>
            </div>
          ))}
          <h3>Тээврийн зардал</h3>
          <form className="job-form-grid worker-form" key={editingTransportCost?.id ?? 'new-transport-cost'} onSubmit={saveTransportCost}>
            <label>Тээврийн зардлын дүн<input name="amount" type="number" min="0.01" step="0.01" required defaultValue={editingTransportCost?.amount ?? ''} /></label>
            <label className="wide-field">Тайлбар<input name="description" defaultValue={editingTransportCost?.description ?? ''} /></label>
            <div className="row-actions">
              <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingTransportCost ? 'Зардал хадгалах' : 'Тээврийн зардал нэмэх'}</button>
              {editingTransportCost && <button className="secondary-button" type="button" onClick={() => setEditingTransportCost(null)} disabled={saving}>Болих</button>}
            </div>
          </form>
          {transportCosts.length === 0 ? <div className="empty-state">Тээврийн зардал бүртгээгүй байна.</div> : transportCosts.map((item) => (
            <div className="task-row transport-cost-row" key={item.id}>
              <div><strong>{item.description || 'Тээврийн зардал'}</strong><small>{item.is_estimated ? 'Төсөвлөсөн' : 'Бодит зардал'}</small></div>
              <strong>{money(item.amount)}</strong>
              <div className="row-actions">
                <button className="secondary-button" type="button" onClick={() => setEditingTransportCost(item)} disabled={saving}>Засах</button>
                <button className="secondary-button" type="button" onClick={() => void deleteTransportCost(item)} disabled={saving}>Устгах</button>
              </div>
            </div>
          ))}
          <button className="primary-button" type="button" onClick={() => void approveFinalCalculation()} disabled={saving || job.final_calculation_status === 'APPROVED'}>Зардлын төлбөрийн шилжүүлэг хийгдсэн</button>
          <p className="job-hint">Энэ товч системд зардлын тооцоог батална; банкны шилжүүлгийг өөрөө гүйцэтгэхгүй.</p>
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
                <label>Төлөв<select name="status" defaultValue={row?.status ?? statuses[0]}>{statuses.map((status) => <option value={status} key={status}>{statusLabels[status] ?? status}</option>)}</select></label>
                <label>Огноо<input name="document_date" type="date" defaultValue={row?.date ?? ''} /></label>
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
          <h2>Гэрээний нийт төлбөр</h2>
          <p className="job-hint">Энэ бүртгэл нь захиалагч гэрээний нийт үнийг танай байгууллагын дансанд бүрэн төлсний дараа хийгдэнэ. Хэсэгчилсэн дүн бүртгэхгүй.</p>
          <div className="payment-summary">
            <span>Хүлээн авсан нийт дүн <strong>{money(paidTotal)}</strong></span>
            <span>Захиалагчийн төлбөрийн төлөв <strong>{paymentStatusLabel(job)}</strong></span>
          </div>
          {job.revenue === null && <p className="job-warning">Эхлээд “Үнийн тооцоо” хэсэгт гэрээний нийт үнийг оруулна уу. Төлбөрийн бүртгэлд энэ нийт дүн автоматаар ашиглагдана.</p>}
          {revenueAmount !== null && revenueAmount <= 0 && <p className="job-warning">Гэрээний нийт үнэ 0₮ тул төлбөр бүртгэх боломжгүй.</p>}
          {revenueAmount !== null && revenueAmount > 0 && payments.length === 0 && (
            <form className="job-form-grid worker-form" onSubmit={addPayment}>
              <label>Бүртгэх дүн<input name="amount" type="number" readOnly value={revenueAmount} /></label>
              <label>Дансанд орсон огноо<input name="payment_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
              <label>Гүйлгээний дугаар<input name="transaction_reference" /></label>
              <label className="wide-field">Тайлбар<input name="description" /></label>
              <button className="primary-button" type="submit" disabled={saving || job.job_status === 'CLOSED'}>{saving ? 'Хадгалж байна…' : 'Гэрээний төлбөр бүрэн орсныг бүртгэх'}</button>
            </form>
          )}
          {editingPayment && (
            <form className="job-form-grid worker-form" key={editingPayment.id} onSubmit={savePayment}>
              <h3 className="wide-field">Өмнөх төлбөрийн бүртгэл засах</h3>
              <label>Гэрээний нийт дүн<input type="number" readOnly value={job.revenue ?? ''} /></label>
              <label>Дансанд орсон огноо<input name="payment_date" type="date" required defaultValue={editingPayment.payment_date} /></label>
              <label>Гүйлгээний дугаар<input name="transaction_reference" defaultValue={editingPayment.transaction_reference ?? ''} /></label>
              <label className="wide-field">Тайлбар<input name="description" defaultValue={editingPayment.description ?? ''} /></label>
              {payments.length > 1 && <p className="job-warning wide-field">Бүрэн төлөлтийг нэг мөрөөр үлдээхийн тулд бусад хуучин мөрийг эхлээд устгана уу.</p>}
              <div className="row-actions">
                <button className="primary-button" type="submit" disabled={saving || job.job_status === 'CLOSED' || job.revenue === null || payments.length > 1}>{saving ? 'Хадгалж байна…' : 'Нийт дүнгээр хадгалах'}</button>
                <button className="secondary-button" type="button" onClick={() => setEditingPayment(null)} disabled={saving}>Болих</button>
              </div>
            </form>
          )}
          {payments.length > 0 && (fullContractPaymentRecorded
            ? <p className="job-hint">Гэрээний нийт төлбөр бүрэн орсныг бүртгэсэн байна.</p>
            : <p className="job-warning">Өмнөх төлбөрийн мөрийг шалгана уу. Бүрэн төлөлтийг гэрээний нийт дүнтэй тэнцүү нэг мөрөөр бүртгэнэ.</p>)}
          {payments.map((payment) => (
            <div className="task-row payment-row" key={payment.id}>
              <div><strong>{money(payment.amount)}</strong><small>{payment.payment_date} · {payment.transaction_reference || 'Гүйлгээний дугааргүй'}</small></div>
              <span>{payment.description || ''}</span>
              <div className="row-actions">
                <button className="secondary-button" type="button" onClick={() => setEditingPayment(payment)} disabled={saving || job.job_status === 'CLOSED'}>Засах</button>
                <button className="secondary-button" type="button" onClick={() => void deletePayment(payment)} disabled={saving || job.job_status === 'CLOSED'}>Устгах</button>
              </div>
            </div>
          ))}
        </section>
      )}
      {tab === 'history' && (
        <section className="panel detail-panel">
          {history.length === 0 ? <div className="empty-state">Өөрчлөлтийн түүх алга байна.</div> : history.map((row) => (
            <div className="task-row" key={row.id}>
              <div>
                <strong>{historyEventLabels[row.to_status]
                  ? historyEventLabels[row.to_status]
                  : row.from_status ? `${historyStatusLabel(row.from_status)} → ${historyStatusLabel(row.to_status)}` : `Анхны төлөв: ${historyStatusLabel(row.to_status)}`}</strong>
                {row.reason && <small>{historyEventLabels[row.to_status] ? 'Дэлгэрэнгүй' : 'Шалтгаан'}: {row.reason}</small>}
              </div>
              <span>{new Date(row.created_at).toLocaleString('mn-MN')}</span>
            </div>
          ))}
        </section>
      )}
    </Layout>
  );
}
