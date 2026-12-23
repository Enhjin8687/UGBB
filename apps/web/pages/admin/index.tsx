import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Layout } from '../../components/Layout';
import { useAuth } from '../../lib/auth/AuthProvider';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

const roles = [
  { value: 'owner', label: 'Эзэн' },
  { value: 'admin', label: 'Админ' },
  { value: 'manager', label: 'Менежер' },
  { value: 'accountant', label: 'Нягтлан' },
  { value: 'worker', label: 'Ажилтан' },
  { value: 'viewer', label: 'Зөвхөн харах' },
];

type ManagedRole = (typeof roles)[number]['value'];
type ManagedUser = {
  id: string;
  email: string;
  username: string;
  role: ManagedRole | 'system_admin' | 'unassigned';
  createdAt: string;
  lastSignInAt: string | null;
};
type SystemLog = {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, string>;
  created_at: string;
};
type ErrorNotification = {
  id: string;
  actor_id: string | null;
  source: string;
  message: string;
  stack: string | null;
  route: string | null;
  status: 'new' | 'reviewed';
  created_at: string;
  reviewed_at: string | null;
};

function roleLabel(role: string) {
  if (role === 'system_admin') {
    return 'Системийн админ';
  }
  if (role === 'unassigned') {
    return 'Эрх тохируулаагүй';
  }
  return roles.find((item) => item.value === role)?.label ?? role;
}

function formatDate(value: string | null) {
  if (!value) {
    return 'Нэвтрээгүй';
  }
  return new Intl.DateTimeFormat('mn-MN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export default function AdminPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [errors, setErrors] = useState<ErrorNotification[]>([]);
  const [roleEdits, setRoleEdits] = useState<Record<string, ManagedRole>>({});
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<ManagedRole>('worker');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const request = useCallback(async (url: string, method = 'GET', body?: unknown) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error('Supabase тохиргоо хийгдээгүй байна.');
    }

    const { data, error } = await supabase.auth.getSession();
    if (error) {
      throw new Error(`Нэвтрэлтийн төлөв шалгаж чадсангүй: ${error.message}`);
    }
    if (!data.session?.access_token) {
      throw new Error('Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.');
    }

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Хүсэлт амжилтгүй боллоо.');
    }
    return result;
  }, []);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const [userResult, monitorResult] = await Promise.all([
        request('/api/admin/users'),
        request('/api/admin/monitoring'),
      ]);
      setUsers(userResult.users);
      setLogs(monitorResult.logs);
      setErrors(monitorResult.errors);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Админ мэдээлэл уншиж чадсангүй.';
      setPageError(message);
      console.error('Админ мэдээлэл ачаалах хүсэлт амжилтгүй:', error);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (user?.email?.toLowerCase() === 'enkhjin.u1@gmail.com') {
      void loadAdminData();
    }
  }, [loadAdminData, user]);

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setPageError('');
    setSuccessMessage('');
    try {
      await request('/api/admin/users', 'POST', { username, email, password, role });
      setUsername('');
      setEmail('');
      setPassword('');
      setSuccessMessage('Хэрэглэгчийн бүртгэл үүслээ.');
      await loadAdminData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Хэрэглэгч үүсгэж чадсангүй.';
      setPageError(message);
      console.error('Хэрэглэгч үүсгэх хүсэлт амжилтгүй:', error);
    } finally {
      setSubmitting(false);
    }
  }

  async function saveRole(target: ManagedUser) {
    const nextRole = roleEdits[target.id];
    if (!nextRole || nextRole === target.role) {
      return;
    }

    setPageError('');
    setSuccessMessage('');
    try {
      await request('/api/admin/users', 'PATCH', { id: target.id, role: nextRole });
      setSuccessMessage(`${target.email} хэрэглэгчийн эрх шинэчлэгдлээ. Шинэ эрх дараагийн нэвтрэлтээс үйлчилнэ.`);
      await loadAdminData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Хэрэглэгчийн эрхийг шинэчилж чадсангүй.';
      setPageError(message);
      console.error('Хэрэглэгчийн эрх өөрчлөх хүсэлт амжилтгүй:', error);
    }
  }

  async function reviewError(id: string) {
    setPageError('');
    try {
      await request('/api/admin/monitoring', 'PATCH', { id });
      await loadAdminData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Алдааны мэдэгдлийг шинэчилж чадсангүй.';
      setPageError(message);
      console.error('Алдааны мэдэгдлийг шинэчлэх хүсэлт амжилтгүй:', error);
    }
  }

  return (
    <Layout>
      <section className="page-heading">
        <div>
          <p className="eyebrow">Зөвхөн системийн админ</p>
          <h1>Админ удирдлага</h1>
          <p className="admin-owner">Нэвтэрсэн: {user?.email}</p>
        </div>
        <button className="secondary-button" onClick={() => void loadAdminData()} disabled={loading}>
          Шинэчлэх
        </button>
      </section>

      {pageError && <p className="form-error admin-notice" role="alert">{pageError}</p>}
      {successMessage && <p className="form-success admin-notice" role="status">{successMessage}</p>}

      <section className="panel admin-section">
        <div className="panel-header">
          <div><p className="eyebrow">Нэвтрэх эрх ба role</p><h2>Шинэ хэрэглэгч бүртгэх</h2></div>
        </div>
        <form className="admin-user-form" onSubmit={createUser}>
          <label>Хэрэглэгчийн нэр
            <input value={username} onChange={(event) => setUsername(event.target.value)} minLength={2} maxLength={80} required />
          </label>
          <label>Нэвтрэх имэйл
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>Нууц үг (12-аас доошгүй)
            <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} required />
          </label>
          <label>Эрхийн түвшин
            <select value={role} onChange={(event) => setRole(event.target.value as ManagedRole)}>
              {roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? 'Үүсгэж байна…' : 'Бүртгэл үүсгэх'}
          </button>
        </form>
        <p className="admin-hint">Нууц үг сервер дээр дамжин Supabase Auth-д хадгалагдана. Логт нууц үгийг бүртгэхгүй.</p>
      </section>

      <section className="panel admin-section">
        <div className="panel-header">
          <div><p className="eyebrow">Supabase Auth хэрэглэгчид</p><h2>Хэрэглэгчийн эрх</h2></div>
          <span className="admin-count">{loading ? 'Уншиж байна…' : `${users.length} бүртгэл`}</span>
        </div>
        {loading ? (
          <div className="empty-state">Хэрэглэгчийн мэдээлэл уншиж байна…</div>
        ) : users.length === 0 ? (
          <div className="empty-state">Supabase Auth-д хэрэглэгч бүртгэгдээгүй байна.</div>
        ) : (
          <div className="admin-table">
            {users.map((item) => (
              <div className="admin-user-row" key={item.id}>
                <div><strong>{item.username || item.email}</strong><small>{item.email}</small></div>
                <small>Сүүлд нэвтэрсэн: {formatDate(item.lastSignInAt)}</small>
                {item.role === 'system_admin' ? (
                  <span className="status purple">{roleLabel(item.role)}</span>
                ) : (
                  <>
                    <select
                      value={roleEdits[item.id] ?? (item.role === 'unassigned' ? '' : item.role)}
                      onChange={(event) => setRoleEdits((current) => ({ ...current, [item.id]: event.target.value as ManagedRole }))}
                      aria-label={`${item.email} эрх`}
                    >
                      {item.role === 'unassigned' && !roleEdits[item.id] && <option value="" disabled>Эрх тохируулаагүй</option>}
                      {roles.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <button className="secondary-button" onClick={() => void saveRole(item)}>Хадгалах</button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel admin-section">
        <div className="panel-header">
          <div><p className="eyebrow">Хянах шаардлагатай</p><h2>Алдааны мэдэгдэл</h2></div>
          <span className="admin-count">{errors.filter((item) => item.status === 'new').length} шинэ</span>
        </div>
        {loading ? (
          <div className="empty-state">Алдааны мэдэгдэл уншиж байна…</div>
        ) : errors.length === 0 ? (
          <div className="empty-state">Алдааны мэдэгдэл бүртгэгдээгүй байна.</div>
        ) : (
          <div className="admin-events">
            {errors.map((item) => (
              <article className="admin-event error-event" key={item.id}>
                <div className="event-heading">
                  <strong>{item.message}</strong>
                  <span className={item.status === 'new' ? 'status orange' : 'status'}>{item.status === 'new' ? 'Шинэ' : 'Шалгасан'}</span>
                </div>
                <p>{item.route || 'Зам тодорхойгүй'} · {formatDate(item.created_at)}</p>
                {item.stack && <details><summary>Техникийн дэлгэрэнгүй</summary><pre>{item.stack}</pre></details>}
                {item.status === 'new' && <button className="secondary-button" onClick={() => void reviewError(item.id)}>Шалгасан болгох</button>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel admin-section">
        <div className="panel-header">
          <div><p className="eyebrow">Админы үйлдэл</p><h2>Системийн лог</h2></div>
          <span className="admin-count">Сүүлийн {logs.length}</span>
        </div>
        {loading ? (
          <div className="empty-state">Системийн лог уншиж байна…</div>
        ) : logs.length === 0 ? (
          <div className="empty-state">Системийн лог бүртгэгдээгүй байна.</div>
        ) : (
          <div className="admin-events">
            {logs.map((item) => (
              <article className="admin-event" key={item.id}>
                <div className="event-heading"><strong>{item.action}</strong><small>{formatDate(item.created_at)}</small></div>
                <p>{item.target_type}{item.target_id ? ` · ${item.target_id}` : ''}</p>
                <pre>{JSON.stringify(item.details, null, 2)}</pre>
              </article>
            ))}
          </div>
        )}
      </section>
    </Layout>
  );
}
