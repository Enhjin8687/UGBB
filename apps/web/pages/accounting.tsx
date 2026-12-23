import { Layout } from '../components/Layout';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';

type Organization = { id: string; name: string };
type Transaction = {
  id: string;
  organization_id: string;
  type: 'income' | 'expense';
  category: string;
  account: string;
  amount: number | string;
  transaction_date: string;
  description: string | null;
};

const accountLabels: Record<string, string> = {
  cash: 'Бэлэн мөнгө',
  bank: 'Банк',
  receivable: 'Авлага',
  payable: 'Өглөг',
  loan: 'Зээл',
};

function money(value: number) {
  return `${value.toLocaleString('mn-MN')}₮`;
}

export default function AccountingPage() {
  const supabase = getSupabaseBrowserClient();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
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
    async function loadTransactions() {
      if (!supabase || !organizationId) {
        setTransactions([]);
        return;
      }
      setLoading(true);
      const { data, error: loadError } = await supabase
        .from('transactions')
        .select('id, organization_id, type, category, account, amount, transaction_date, description')
        .eq('organization_id', organizationId)
        .order('transaction_date', { ascending: false });
      if (loadError) {
        setError(loadError.message);
      } else {
        setTransactions((data ?? []) as Transaction[]);
      }
      setLoading(false);
    }
    void loadTransactions();
  }, [organizationId]);

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !organizationId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const targetOrganizationId = editingTransaction?.organization_id ?? organizationId;
    setSaving(true);
    setError('');
    const payload = {
      organization_id: targetOrganizationId,
      type: String(form.get('type')),
      category: String(form.get('category') ?? '').trim(),
      account: String(form.get('account')),
      amount: Number(form.get('amount')),
      transaction_date: String(form.get('transaction_date')),
      description: String(form.get('description') ?? '').trim() || null,
    };
    const result = editingTransaction
      ? await supabase.from('transactions').update(payload).eq('id', editingTransaction.id)
      : await supabase.from('transactions').insert(payload);
    if (result.error) {
      setError(result.error.message);
      setSaving(false);
      return;
    }
    formElement.reset();
    setShowForm(false);
    setEditingTransaction(null);
    setSaving(false);
    const { data, error: loadError } = await supabase
      .from('transactions')
      .select('id, organization_id, type, category, account, amount, transaction_date, description')
      .eq('organization_id', targetOrganizationId)
      .order('transaction_date', { ascending: false });
    if (loadError) setError(loadError.message);
    else setTransactions((data ?? []) as Transaction[]);
  }

  async function deleteTransaction(transaction: Transaction) {
    if (!supabase || !window.confirm('Энэ санхүүгийн гүйлгээг устгах уу?')) return;
    setSaving(true);
    setError('');
    const { error: deleteError } = await supabase.from('transactions').delete().eq('id', transaction.id);
    if (deleteError) {
      setError(deleteError.message);
      setSaving(false);
      return;
    }
    const { data, error: loadError } = await supabase
      .from('transactions')
      .select('id, organization_id, type, category, account, amount, transaction_date, description')
      .eq('organization_id', transaction.organization_id)
      .order('transaction_date', { ascending: false });
    if (loadError) setError(loadError.message);
    else setTransactions((data ?? []) as Transaction[]);
    setSaving(false);
  }

  const totals = useMemo(() => {
    const totalByAccount = (account: string) => transactions
      .filter((transaction) => transaction.account === account)
      .reduce((sum, transaction) => {
        const amount = Number(transaction.amount);
        return sum + (Number.isFinite(amount) ? amount : 0);
      }, 0);
    return {
      cash: totalByAccount('cash'),
      bank: totalByAccount('bank'),
      receivable: totalByAccount('receivable'),
      payable: totalByAccount('payable'),
    };
  }, [transactions]);

  return (
    <Layout>
      <section className="page-heading">
        <div><p className="eyebrow">Орлого, зарлага, авлага</p><h1>Санхүү</h1></div>
        <div className="header-actions">
          {organizations.length > 1 && (
            <select aria-label="Байгууллага сонгох" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} disabled={showForm}>
              {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
            </select>
          )}
          <button className="primary-button" onClick={() => { setEditingTransaction(null); setShowForm(true); }} disabled={!organizationId}>+ Шинэ гүйлгээ</button>
        </div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {organizations.length === 0 && !loading && (
        <div className="empty-state wide-empty">Эхлээд <Link href="/organizations">байгууллага бүртгэнэ үү</Link>.</div>
      )}
      {showForm && (
        <form key={editingTransaction?.id ?? 'new-transaction'} className="job-create-panel" onSubmit={saveTransaction}>
          <div className="panel-header"><div><p className="eyebrow">{editingTransaction ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p><h2>Санхүүгийн гүйлгээ</h2></div><button type="button" className="text-button" onClick={() => { setShowForm(false); setEditingTransaction(null); }}>Хаах</button></div>
          <div className="job-form-grid">
            <label>Төрөл<select name="type" defaultValue={editingTransaction?.type ?? 'income'}><option value="income">Орлого</option><option value="expense">Зарлага</option></select></label>
            <label>Ангилал <span className="required">*</span><input name="category" required maxLength={100} defaultValue={editingTransaction?.category ?? ''} /></label>
            <label>Данс<select name="account" defaultValue={editingTransaction?.account ?? 'cash'}><option value="cash">Бэлэн мөнгө</option><option value="bank">Банк</option><option value="receivable">Авлага</option><option value="payable">Өглөг</option><option value="loan">Зээл</option></select></label>
            <label>Дүн <span className="required">*</span><input name="amount" type="number" min="0" step="0.01" required defaultValue={editingTransaction?.amount ?? ''} /></label>
            <label>Огноо <span className="required">*</span><input name="transaction_date" type="date" required defaultValue={editingTransaction?.transaction_date ?? new Date().toISOString().slice(0, 10)} /></label>
            <label className="wide-field">Тайлбар<input name="description" maxLength={500} defaultValue={editingTransaction?.description ?? ''} /></label>
          </div>
          <div className="job-form-actions"><button className="secondary-button" type="button" onClick={() => { setShowForm(false); setEditingTransaction(null); }}>Цуцлах</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Хадгалж байна…' : editingTransaction ? 'Өөрчлөлт хадгалах' : 'Гүйлгээ бүртгэх'}</button></div>
        </form>
      )}
      <section className="stat-grid accounting-stats">
        <article className="stat-card"><span>Бэлэн мөнгө</span><strong>{money(totals.cash)}</strong><small>Касс</small></article>
        <article className="stat-card"><span>Банк</span><strong>{money(totals.bank)}</strong><small>Банкны данс</small></article>
        <article className="stat-card"><span>Авлага</span><strong>{money(totals.receivable)}</strong><small>Бүртгэсэн гүйлгээ</small></article>
        <article className="stat-card"><span>Өглөг</span><strong>{money(totals.payable)}</strong><small>Бүртгэсэн гүйлгээ</small></article>
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><p className="eyebrow">Сүүлийн гүйлгээ</p><h2>Санхүүгийн бүртгэл</h2></div>
        </div>
        <div className="table">
          <div className="table-row accounting-row accounting-head"><strong>Гүйлгээ</strong><strong>Төрөл / ангилал</strong><strong>Данс</strong><strong>Дүн</strong><strong>Үйлдэл</strong></div>
          {loading ? (
            <div className="empty-state">Санхүүгийн мэдээлэл ачаалж байна…</div>
          ) : transactions.length === 0 ? (
            <div className="empty-state">Одоохондоо санхүүгийн гүйлгээ байхгүй байна.</div>
          ) : transactions.map((transaction) => (
            <div className="table-row accounting-row" key={transaction.id}>
              <div><strong>{transaction.description || transaction.category}</strong><small>{transaction.transaction_date}</small></div>
              <span className="status">{transaction.type === 'income' ? 'Орлого' : 'Зарлага'} · {transaction.category}</span>
              <small>{accountLabels[transaction.account] ?? transaction.account}</small>
              <strong className={transaction.type === 'income' ? 'positive' : 'negative'}>{money(Number(transaction.amount))}</strong>
              <div className="row-actions">
                <button className="secondary-button" onClick={() => { setOrganizationId(transaction.organization_id); setEditingTransaction(transaction); setShowForm(true); }} disabled={saving}>Засах</button>
                <button className="secondary-button" onClick={() => void deleteTransaction(transaction)} disabled={saving}>Устгах</button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </Layout>
  );
}
