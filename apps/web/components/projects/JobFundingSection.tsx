import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

export type FundingSummary = {
  requested: number;
  approved: number;
  transferred: number;
  allocated: number;
  returned: number;
  unsettled: number;
  hasOpenSettlement: boolean;
};

type Employee = { id: string; name: string };
type Expense = { id: string; category: string; amount: number | string; description: string | null; is_estimated: boolean };
type FundingRequest = {
  id: string;
  requested_date: string;
  requested_amount: number | string;
  purpose: string;
  notes: string | null;
  requested_by: string;
  status: string;
  approved_amount: number | string | null;
  settlement_status: string;
};
type FundingTransfer = {
  id: string;
  funding_request_id: string;
  transfer_date: string;
  amount: number | string;
  received_by_employee_id: string | null;
  received_by_name: string;
  notes: string | null;
};
type Allocation = {
  id: string;
  funding_transfer_id: string;
  expense_id: string;
  allocated_amount: number | string;
  notes: string | null;
};
type FundingReturn = {
  id: string;
  funding_transfer_id: string;
  returned_at: string;
  amount: number | string;
  returned_by_name: string;
  received_by_name: string;
  notes: string | null;
};

type Props = {
  jobId: string;
  organizationId: string;
  employees: Employee[];
  expenses: Expense[];
  canManageJobs: boolean;
  canManageFinance: boolean;
  closed: boolean;
  onSummaryChange: (summary: FundingSummary) => void;
  onChanged: () => Promise<void>;
};

const initialSummary: FundingSummary = {
  requested: 0,
  approved: 0,
  transferred: 0,
  allocated: 0,
  returned: 0,
  unsettled: 0,
  hasOpenSettlement: false,
};

const requestStatusLabels: Record<string, string> = {
  PENDING: 'Хүлээгдэж байна',
  APPROVED: 'Баталсан',
  REJECTED: 'Татгалзсан',
  PARTIALLY_TRANSFERRED: 'Хэсэгчлэн шилжүүлсэн',
  TRANSFERRED: 'Бүрэн шилжүүлсэн',
};

const settlementStatusLabels: Record<string, string> = {
  NOT_STARTED: 'Эхлээгүй',
  UNSETTLED: 'Тооцоо дутуу',
  SETTLED: 'Тооцоо нийлсэн',
};

const expenseLabels: Record<string, string> = {
  MATERIAL: 'Материал',
  TRANSPORT: 'Тээвэр',
  LABOR: 'Ажиллах хүч',
  OTHER: 'Бусад',
};

function amount(value: number | string | null | undefined) {
  if (value === null || value === undefined) return 'Тодорхойгүй';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed.toLocaleString('mn-MN')}₮` : 'Тодорхойгүй';
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function JobFundingSection({
  jobId,
  organizationId,
  employees,
  expenses,
  canManageJobs,
  canManageFinance,
  closed,
  onSummaryChange,
  onChanged,
}: Props) {
  const supabase = getSupabaseBrowserClient();
  const [requests, setRequests] = useState<FundingRequest[]>([]);
  const [transfers, setTransfers] = useState<FundingTransfer[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [returns, setReturns] = useState<FundingReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editingAllocation, setEditingAllocation] = useState<Allocation | null>(null);

  const load = useCallback(async () => {
    if (!supabase) {
      setError('Supabase тохиргоо хийгдээгүй байна.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    const [requestResult, transferResult, allocationResult, returnResult] = await Promise.all([
      supabase.from('job_funding_requests').select('*').eq('job_id', jobId).order('created_at', { ascending: false }),
      supabase.from('job_funding_transfers').select('*').eq('job_id', jobId).order('transfer_date'),
      supabase.from('funding_expense_allocations').select('*').eq('job_id', jobId).order('created_at'),
      supabase.from('funding_returns').select('*').eq('job_id', jobId).order('returned_at'),
    ]);
    const failed = [requestResult, transferResult, allocationResult, returnResult].find((result) => result.error)?.error;
    if (failed) {
      console.error('Санхүүжилтийн бүртгэл ачаалахад алдаа гарлаа:', failed);
      setError(failed.message);
      setLoading(false);
      return;
    }

    const nextRequests = (requestResult.data ?? []) as FundingRequest[];
    const nextTransfers = (transferResult.data ?? []) as FundingTransfer[];
    const nextAllocations = (allocationResult.data ?? []) as Allocation[];
    const nextReturns = (returnResult.data ?? []) as FundingReturn[];
    setRequests(nextRequests);
    setTransfers(nextTransfers);
    setAllocations(nextAllocations);
    setReturns(nextReturns);

    const transferred = nextTransfers.reduce((sum, item) => sum + Number(item.amount), 0);
    const allocated = nextAllocations.reduce((sum, item) => sum + Number(item.allocated_amount), 0);
    const returned = nextReturns.reduce((sum, item) => sum + Number(item.amount), 0);
    const outstandingByTransfer = nextTransfers.reduce((sum, transfer) => {
      const used = nextAllocations
        .filter((row) => row.funding_transfer_id === transfer.id)
        .reduce((total, row) => total + Number(row.allocated_amount), 0);
      const refunded = nextReturns
        .filter((row) => row.funding_transfer_id === transfer.id)
        .reduce((total, row) => total + Number(row.amount), 0);
      return sum + Math.max(0, Number(transfer.amount) - used - refunded);
    }, 0);
    const transferredRequestIds = new Set(nextTransfers.map((item) => item.funding_request_id));
    const nextSummary: FundingSummary = {
      requested: nextRequests.reduce((sum, item) => sum + Number(item.requested_amount), 0),
      approved: nextRequests.reduce((sum, item) => sum + Number(item.approved_amount ?? 0), 0),
      transferred,
      allocated,
      returned,
      unsettled: outstandingByTransfer,
      hasOpenSettlement: nextRequests.some((request) =>
        transferredRequestIds.has(request.id) && request.settlement_status !== 'SETTLED',
      ) || outstandingByTransfer > 0,
    };
    onSummaryChange(nextSummary);
    setLoading(false);
  }, [jobId, onSummaryChange, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const actualExpenseTotal = useMemo(
    () => expenses.filter((item) => !item.is_estimated).reduce((sum, item) => sum + Number(item.amount), 0),
    [expenses],
  );
  const actualExpenses = useMemo(() => expenses.filter((item) => !item.is_estimated), [expenses]);

  async function completeChange() {
    await load();
    await onChanged();
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || closed) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('job_funding_requests').insert({
      organization_id: organizationId,
      job_id: jobId,
      requested_date: String(form.get('requested_date')),
      requested_amount: Number(form.get('requested_amount')),
      purpose: String(form.get('purpose') ?? '').trim(),
      notes: String(form.get('notes') ?? '').trim() || null,
    });
    setSaving(false);
    if (insertError) {
      console.error('Санхүүжилтийн хүсэлт хадгалахад алдаа гарлаа:', insertError);
      setError(insertError.message);
      return;
    }
    formElement.reset();
    await completeChange();
  }

  async function reviewRequest(request: FundingRequest, status: 'APPROVED' | 'REJECTED', approvedAmount?: number) {
    if (!supabase || closed) return;
    setSaving(true);
    setError('');
    const { error: updateError } = await supabase.from('job_funding_requests')
      .update(status === 'APPROVED' ? { status, approved_amount: approvedAmount } : { status })
      .eq('id', request.id);
    setSaving(false);
    if (updateError) {
      console.error('Санхүүжилтийн хүсэлтийг хянахад алдаа гарлаа:', updateError);
      setError(updateError.message);
      return;
    }
    await completeChange();
  }

  async function recordTransfer(request: FundingRequest, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || closed) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const employeeId = String(form.get('received_by_employee_id') ?? '');
    const receiverName = employees.find((employee) => employee.id === employeeId)?.name
      || String(form.get('received_by_name') ?? '').trim();
    if (!receiverName) {
      setError('Мөнгө хүлээн авсан ажилтны нэр шаардлагатай.');
      return;
    }

    setSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('job_funding_transfers').insert({
      organization_id: organizationId,
      job_id: jobId,
      funding_request_id: request.id,
      transfer_date: String(form.get('transfer_date')),
      amount: Number(form.get('amount')),
      received_by_employee_id: employeeId || null,
      received_by_name: receiverName,
      notes: String(form.get('notes') ?? '').trim() || null,
    });
    setSaving(false);
    if (insertError) {
      console.error('Шилжүүлэг хадгалахад алдаа гарлаа:', insertError);
      setError(insertError.message);
      return;
    }
    formElement.reset();
    await completeChange();
  }

  async function saveAllocation(transfer: FundingTransfer, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || closed) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError('');
    const payload = {
      organization_id: organizationId,
      job_id: jobId,
      funding_transfer_id: transfer.id,
      expense_id: String(form.get('expense_id')),
      allocated_amount: Number(form.get('allocated_amount')),
      notes: String(form.get('notes') ?? '').trim() || null,
    };
    const result = editingAllocation
      ? await supabase.from('funding_expense_allocations').update(payload).eq('id', editingAllocation.id)
      : await supabase.from('funding_expense_allocations').insert(payload);
    setSaving(false);
    if (result.error) {
      console.error('Санхүүжилтийн зарцуулалт хадгалахад алдаа гарлаа:', result.error);
      setError(result.error.message);
      return;
    }
    setEditingAllocation(null);
    formElement.reset();
    await completeChange();
  }

  async function deleteAllocation(item: Allocation) {
    if (!supabase || closed || !window.confirm('Энэ санхүүжилтийн зарцуулалтын бүртгэлийг цуцлах уу?')) return;
    setSaving(true);
    setError('');
    const { error: deleteError } = await supabase.from('funding_expense_allocations').delete().eq('id', item.id);
    setSaving(false);
    if (deleteError) {
      console.error('Санхүүжилтийн зарцуулалт цуцлахад алдаа гарлаа:', deleteError);
      setError(deleteError.message);
      return;
    }
    if (editingAllocation?.id === item.id) setEditingAllocation(null);
    await completeChange();
  }

  async function recordReturn(transfer: FundingTransfer, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || closed) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const returnedEmployeeId = String(form.get('returned_by_employee_id') ?? '');
    const receivedEmployeeId = String(form.get('received_by_employee_id') ?? '');
    const returnedName = employees.find((employee) => employee.id === returnedEmployeeId)?.name
      || String(form.get('returned_by_name') ?? '').trim();
    const receivedName = employees.find((employee) => employee.id === receivedEmployeeId)?.name
      || String(form.get('received_by_name') ?? '').trim();
    if (!returnedName || !receivedName) {
      setError('Буцаасан болон хүлээн авсан ажилтны нэрийг оруулна уу.');
      return;
    }

    setSaving(true);
    setError('');
    const { error: insertError } = await supabase.from('funding_returns').insert({
      organization_id: organizationId,
      job_id: jobId,
      funding_transfer_id: transfer.id,
      returned_at: String(form.get('returned_at')),
      amount: Number(form.get('amount')),
      returned_by_employee_id: returnedEmployeeId || null,
      returned_by_name: returnedName,
      received_by_employee_id: receivedEmployeeId || null,
      received_by_name: receivedName,
      notes: String(form.get('notes') ?? '').trim() || null,
    });
    setSaving(false);
    if (insertError) {
      console.error('Мөнгө буцаан тушаахад алдаа гарлаа:', insertError);
      setError(insertError.message);
      return;
    }
    formElement.reset();
    await completeChange();
  }

  async function settleRequest(request: FundingRequest) {
    if (!supabase || closed) return;
    setSaving(true);
    setError('');
    const { error: settleError } = await supabase.rpc('settle_job_funding_request', { p_request_id: request.id });
    setSaving(false);
    if (settleError) {
      console.error('Санхүүжилтийн тооцоо нийлэхэд алдаа гарлаа:', settleError);
      setError(settleError.message);
      return;
    }
    await completeChange();
  }

  if (loading) return <section className="panel detail-panel"><div className="empty-state">Санхүүжилтийн мэдээлэл ачаалж байна…</div></section>;

  return (
    <section className="panel detail-panel">
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="detail-grid funding-summary-grid">
        <div><small>Хүссэн мөнгө</small><strong>{amount(requests.reduce((sum, item) => sum + Number(item.requested_amount), 0))}</strong></div>
        <div><small>Баталсан мөнгө</small><strong>{amount(requests.reduce((sum, item) => sum + Number(item.approved_amount ?? 0), 0))}</strong></div>
        <div><small>Шилжүүлсэн мөнгө</small><strong>{amount(transfers.reduce((sum, item) => sum + Number(item.amount), 0))}</strong></div>
        <div><small>Бодит зардал</small><strong>{amount(actualExpenseTotal)}</strong></div>
        <div><small>Зарцуулсан санхүүжилт</small><strong>{amount(allocations.reduce((sum, item) => sum + Number(item.allocated_amount), 0))}</strong></div>
        <div><small>Буцаан тушаасан</small><strong>{amount(returns.reduce((sum, item) => sum + Number(item.amount), 0))}</strong></div>
        <div><small>Тооцооны үлдэгдэл</small><strong>{amount(Math.max(0, transfers.reduce((sum, item) => sum + Number(item.amount), 0) - allocations.reduce((sum, item) => sum + Number(item.allocated_amount), 0) - returns.reduce((sum, item) => sum + Number(item.amount), 0)))}</strong></div>
      </div>

      {canManageJobs && !closed && (
        <form className="job-form-grid worker-form funding-request-form" onSubmit={(event) => void createRequest(event)}>
          <h3 className="wide-field">Санхүүжилт хүсэх</h3>
          <label>Хүссэн огноо<input name="requested_date" type="date" required defaultValue={today()} /></label>
          <label>Хүссэн дүн<input name="requested_amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Зориулалт<input name="purpose" required maxLength={240} /></label>
          <label className="wide-field">Тайлбар<textarea name="notes" rows={2} /></label>
          <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : 'Хүсэлт бүртгэх'}</button>
        </form>
      )}

      {requests.length === 0 ? (
        <div className="empty-state">Санхүүжилтийн хүсэлт бүртгээгүй байна.</div>
      ) : requests.map((request) => {
        const requestTransfers = transfers.filter((item) => item.funding_request_id === request.id);
        const requestTransferred = requestTransfers.reduce((sum, item) => sum + Number(item.amount), 0);
        const remainingApproved = Math.max(0, Number(request.approved_amount ?? 0) - requestTransferred);
        return (
          <article className="funding-request-card" key={request.id}>
            <div className="funding-request-heading">
              <div>
                <strong>{request.purpose}</strong>
                <small>{request.requested_date} · Хүссэн: {amount(request.requested_amount)}</small>
              </div>
              <div className="funding-statuses">
                <span className="status orange">{requestStatusLabels[request.status] ?? request.status}</span>
                <span className={`status ${request.settlement_status === 'SETTLED' ? '' : 'orange'}`}>
                  Тооцоо: {settlementStatusLabels[request.settlement_status] ?? request.settlement_status}
                </span>
              </div>
            </div>
            {request.notes && <p>{request.notes}</p>}
            {request.approved_amount !== null && (
              <p className="funding-request-meta">Баталсан: {amount(request.approved_amount)} · Шилжүүлсэн: {amount(requestTransferred)} · Шилжүүлэх үлдэгдэл: {amount(remainingApproved)}</p>
            )}

            {canManageFinance && !closed && request.status === 'PENDING' && (
              <div className="funding-review-row">
                <label>Батлах дүн
                  <input
                    type="number"
                    min="0.01"
                    max={Number(request.requested_amount)}
                    step="0.01"
                    defaultValue={request.requested_amount}
                    id={`funding-approval-${request.id}`}
                  />
                </label>
                <button className="primary-button" type="button" disabled={saving} onClick={() => {
                  const input = document.getElementById(`funding-approval-${request.id}`) as HTMLInputElement | null;
                  const approved = Number(input?.value);
                  if (!Number.isFinite(approved) || approved <= 0 || approved > Number(request.requested_amount)) {
                    setError('Батлах дүн нь хүссэн дүнгээс ихгүй, 0-ээс их байна.');
                    return;
                  }
                  void reviewRequest(request, 'APPROVED', approved);
                }}>Батлах</button>
                <button className="secondary-button" type="button" disabled={saving} onClick={() => void reviewRequest(request, 'REJECTED')}>Татгалзах</button>
              </div>
            )}

            {canManageFinance && !closed && remainingApproved > 0 && ['APPROVED','PARTIALLY_TRANSFERRED'].includes(request.status) && (
              <form className="job-form-grid funding-inline-form" onSubmit={(event) => void recordTransfer(request, event)}>
                <h4 className="wide-field">Шилжүүлэг бүртгэх</h4>
                <label>Огноо<input name="transfer_date" type="date" required defaultValue={today()} /></label>
                <label>Дүн<input name="amount" type="number" min="0.01" max={remainingApproved} step="0.01" required /></label>
                <label>Хүлээн авсан ажилтан
                  <select name="received_by_employee_id" defaultValue="">
                    <option value="">Түр ажилтан / нэрээр</option>
                    {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
                  </select>
                </label>
                <label>Хүлээн авсан хүний нэр<input name="received_by_name" /></label>
                <label className="wide-field">Тайлбар<input name="notes" /></label>
                <button className="primary-button" type="submit" disabled={saving}>Шилжүүлэг хадгалах</button>
              </form>
            )}

            {requestTransfers.length === 0 ? (
              <p className="job-hint">Одоогоор мөнгө шилжүүлээгүй байна.</p>
            ) : requestTransfers.map((transfer) => {
              const transferAllocations = allocations.filter((item) => item.funding_transfer_id === transfer.id);
              const transferReturns = returns.filter((item) => item.funding_transfer_id === transfer.id);
              const allocatedAmount = transferAllocations.reduce((sum, item) => sum + Number(item.allocated_amount), 0);
              const returnedAmount = transferReturns.reduce((sum, item) => sum + Number(item.amount), 0);
              const remainingTransfer = Math.max(0, Number(transfer.amount) - allocatedAmount - returnedAmount);
              return (
                <div className="funding-transfer-card" key={transfer.id}>
                  <div className="funding-transfer-heading">
                    <strong>{amount(transfer.amount)}</strong>
                    <span>{transfer.transfer_date} · Хүлээн авсан: {transfer.received_by_name}</span>
                    <span>Зарцуулсан: {amount(allocatedAmount)} · Буцаасан: {amount(returnedAmount)} · Үлдэгдэл: {amount(remainingTransfer)}</span>
                  </div>
                  {transfer.notes && <small>{transfer.notes}</small>}

                  {canManageJobs && !closed && actualExpenses.length > 0
                    && (!editingAllocation || editingAllocation.funding_transfer_id === transfer.id) && (
                    <form
                      className="job-form-grid funding-inline-form"
                      key={editingAllocation?.id ?? `${transfer.id}-new-allocation`}
                      onSubmit={(event) => void saveAllocation(transfer, event)}
                    >
                      <h4 className="wide-field">{editingAllocation?.funding_transfer_id === transfer.id ? 'Зарцуулалт засах' : 'Зарцуулалт бүртгэх'}</h4>
                      <label>Бодит зардал
                        <select name="expense_id" required defaultValue={editingAllocation?.funding_transfer_id === transfer.id ? editingAllocation.expense_id : ''}>
                          <option value="" disabled>Зардал сонгох</option>
                          {actualExpenses.map((expense) => (
                            <option value={expense.id} key={expense.id}>
                              {expenseLabels[expense.category] ?? expense.category} · {expense.description || 'Зардал'} · {amount(expense.amount)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>Зарцуулсан дүн<input name="allocated_amount" type="number" min="0.01" step="0.01" required defaultValue={editingAllocation?.funding_transfer_id === transfer.id ? editingAllocation.allocated_amount : ''} /></label>
                      <label className="wide-field">Тайлбар<input name="notes" defaultValue={editingAllocation?.funding_transfer_id === transfer.id ? editingAllocation.notes ?? '' : ''} /></label>
                      <div className="row-actions">
                        <button className="primary-button" type="submit" disabled={saving}>{editingAllocation?.funding_transfer_id === transfer.id ? 'Зарцуулалт хадгалах' : 'Зарцуулалт бүртгэх'}</button>
                        {editingAllocation?.funding_transfer_id === transfer.id && <button className="secondary-button" type="button" disabled={saving} onClick={() => setEditingAllocation(null)}>Болих</button>}
                      </div>
                    </form>
                  )}
                  {transferAllocations.map((allocation) => (
                    <div className="funding-ledger-row" key={allocation.id}>
                      <span>{actualExpenses.find((expense) => expense.id === allocation.expense_id)?.description || 'Бодит зардал'} · {amount(allocation.allocated_amount)}</span>
                      {allocation.notes && <small>{allocation.notes}</small>}
                      {canManageJobs && !closed && (
                        <div className="row-actions">
                          <button className="secondary-button" type="button" disabled={saving} onClick={() => setEditingAllocation(allocation)}>Засах</button>
                          <button className="secondary-button" type="button" disabled={saving} onClick={() => void deleteAllocation(allocation)}>Цуцлах</button>
                        </div>
                      )}
                    </div>
                  ))}

                  {canManageFinance && !closed && remainingTransfer > 0 && (
                    <form className="job-form-grid funding-inline-form" onSubmit={(event) => void recordReturn(transfer, event)}>
                      <h4 className="wide-field">Мөнгө буцаан тушаах</h4>
                      <label>Огноо<input name="returned_at" type="date" required defaultValue={today()} /></label>
                      <label>Буцаасан дүн<input name="amount" type="number" min="0.01" max={remainingTransfer} step="0.01" required /></label>
                      <label>Буцаасан ажилтан
                        <select name="returned_by_employee_id" defaultValue="">
                          <option value="">Түр ажилтан / нэрээр</option>
                          {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
                        </select>
                      </label>
                      <label>Буцаасан хүний нэр<input name="returned_by_name" /></label>
                      <label>Хүлээн авсан ажилтан
                        <select name="received_by_employee_id" defaultValue="">
                          <option value="">Түр ажилтан / нэрээр</option>
                          {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
                        </select>
                      </label>
                      <label>Хүлээн авсан хүний нэр<input name="received_by_name" /></label>
                      <label className="wide-field">Тайлбар<input name="notes" /></label>
                      <button className="primary-button" type="submit" disabled={saving}>Буцаалт бүртгэх</button>
                    </form>
                  )}
                  {transferReturns.map((item) => (
                    <div className="funding-ledger-row" key={item.id}>
                      <span>{item.returned_at} · Буцаасан: {item.returned_by_name} · Хүлээн авсан: {item.received_by_name} · {amount(item.amount)}</span>
                      {item.notes && <small>{item.notes}</small>}
                    </div>
                  ))}
                </div>
              );
            })}

            {canManageFinance && !closed && requestTransfers.length > 0 && request.settlement_status !== 'SETTLED'
              && requestTransfers.every((transfer) => {
                const used = allocations.filter((item) => item.funding_transfer_id === transfer.id)
                  .reduce((sum, item) => sum + Number(item.allocated_amount), 0);
                const refunded = returns.filter((item) => item.funding_transfer_id === transfer.id)
                  .reduce((sum, item) => sum + Number(item.amount), 0);
                return used + refunded === Number(transfer.amount);
              }) && (
                <button className="primary-button" type="button" disabled={saving} onClick={() => void settleRequest(request)}>
                  Санхүүжилтийн тооцоо нийлэх
                </button>
              )}
          </article>
        );
      })}
    </section>
  );
}

export { initialSummary as emptyFundingSummary };
