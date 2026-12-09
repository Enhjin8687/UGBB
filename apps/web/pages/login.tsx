import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '../lib/auth/AuthProvider';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, configError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      void router.replace('/');
    }
  }, [loading, router, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage('');
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage('Supabase тохиргоо хийгдээгүй байна.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        setErrorMessage('Нэвтрэх мэдээлэл буруу эсвэл нэвтрэлт амжилтгүй боллоо.');
        console.error('Нэвтрэх хүсэлт амжилтгүй:', error.message);
        return;
      }

      const next = typeof router.query.next === 'string' ? router.query.next : '/';
      await router.replace(next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/');
    } catch (error) {
      setErrorMessage('Нэвтрэх үйлчилгээтэй холбогдож чадсангүй. Дахин оролдоно уу.');
      console.error('Нэвтрэх үйлчилгээний хүсэлт бүтэлгүй:', error);
    } finally {
      setSubmitting(false);
    }

  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="login-brand">
          <span className="brand-mark">UG</span>
          <div><strong>UGBB</strong><small>Бизнес удирдлага</small></div>
        </div>
        <p className="eyebrow">Нэвтрэх</p>
        <h1>Тавтай морил</h1>
        <p className="login-description">Бүртгэлтэй имэйл болон нууц үгээ оруулна уу.</p>

        <form className="form-stack" onSubmit={handleSubmit}>
          <label>
            Имэйл
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            Нууц үг
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {(errorMessage || configError) && (
            <p className="form-error" role="alert">{errorMessage || configError}</p>
          )}
          <button className="primary-button submit-button" type="submit" disabled={submitting}>
            {submitting ? 'Шалгаж байна…' : 'Нэвтрэх'}
          </button>
        </form>
        <p className="login-footnote">Бүртгэлийг системийн админ үүсгэнэ.</p>
      </section>
    </main>
  );
}
