import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../lib/auth/AuthProvider';
import { getSupabaseBrowserClient } from '../lib/supabase/browser';

const SYSTEM_ADMIN_EMAIL = 'enkhjin.u1@gmail.com';

const navigation = [
  { href: '/', label: 'Нүүр', short: 'Н' },
  { href: '/clients', label: 'Харилцагч', short: 'Х' },
  { href: '/organizations', label: 'Байгууллага', short: 'Б' },
  { href: '/projects', label: 'Ажил', short: 'А' },
  { href: '/employees', label: 'Ажилтан', short: 'Ж' },
  { href: '/accounting', label: 'Санхүү', short: 'С' },
  { href: '/acts', label: 'Акт / Ибаримт', short: 'Б' },
];

const roleNavigation: Record<string, string[]> = {
  owner: navigation.map((item) => item.href),
  admin: navigation.map((item) => item.href),
  manager: navigation.map((item) => item.href),
  accountant: ['/', '/clients', '/organizations', '/projects', '/accounting', '/acts'],
  worker: ['/', '/organizations', '/projects', '/employees'],
  viewer: navigation.map((item) => item.href),
  unassigned: ['/', '/organizations'],
};

const roleLabels: Record<string, string> = {
  owner: 'Эзэн',
  admin: 'Админ',
  manager: 'Менежер',
  accountant: 'Нягтлан',
  worker: 'Ажилтан',
  viewer: 'Зөвхөн харах',
  unassigned: 'Эрх тохируулаагүй',
};

export function Layout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const isSystemAdmin = user?.email?.toLowerCase() === SYSTEM_ADMIN_EMAIL;
  const role = isSystemAdmin
    ? 'system_admin'
    : typeof user?.app_metadata.role === 'string'
      ? user.app_metadata.role
      : 'viewer';
  const allowedNavigation = isSystemAdmin
    ? navigation
    : navigation.filter((item) => (roleNavigation[role] ?? roleNavigation.unassigned).includes(item.href));
  const isForbiddenRoute =
    router.pathname.startsWith('/admin') && !isSystemAdmin ||
    !router.pathname.startsWith('/admin') &&
      router.pathname !== '/login' &&
      !allowedNavigation.some((item) =>
        router.pathname === item.href ||
        (item.href !== '/' && router.pathname.startsWith(`${item.href}/`)),
      );

  useEffect(() => {
    if (loading || router.pathname === '/login') {
      return;
    }
    if (!user) {
      void router.replace({ pathname: '/login', query: { next: router.asPath } })
        .catch((error: unknown) => console.error('Нэвтрэх хуудас нээж чадсангүй:', error));
      return;
    }
    if (router.pathname.startsWith('/admin') && !isSystemAdmin) {
      void router.replace('/')
        .catch((error: unknown) => console.error('Нүүр хуудас руу шилжүүлж чадсангүй:', error));
      return;
    }
    if (user && isForbiddenRoute) {
      void router.replace('/')
        .catch((error: unknown) => console.error('Эрхийн хүрээн дэх нүүр хуудас нээж чадсангүй:', error));
    }
  }, [isForbiddenRoute, isSystemAdmin, loading, router, user]);

  if (router.pathname === '/login') {
    return <>{children}</>;
  }
  if (loading || !user || isForbiddenRoute) {
    return <main className="auth-loading" aria-live="polite">Нэвтрэлтийг шалгаж байна…</main>;
  }

  const visibleNavigation = isSystemAdmin
    ? [...allowedNavigation, { href: '/admin', label: 'Админ', short: '⚙' }]
    : allowedNavigation;
  const displayName =
    (typeof user.user_metadata.username === 'string' && user.user_metadata.username) ||
    user.email ||
    'Хэрэглэгч';
  const avatar = displayName.slice(0, 2).toUpperCase();

  async function signOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setLogoutError('Supabase тохиргоо хийгдээгүй байна.');
      return;
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setLogoutError('Системээс гарах үед алдаа гарлаа.');
        console.error('Гарах хүсэлт амжилтгүй:', error.message);
        return;
      }
      await router.replace('/login');
    } catch (error) {
      setLogoutError('Системээс гарах үед алдаа гарлаа.');
      console.error('Системээс гарах хүсэлт бүтэлгүй:', error);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand" aria-label="UGBB нүүр хуудас">
          <span className="brand-mark">UG</span>
          <span>
            <strong>UGBB</strong>
            <small>Бизнес удирдлага</small>
          </span>
        </Link>

        <nav className="navigation" aria-label="Үндсэн цэс">
          {visibleNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={
                router.pathname === item.href ||
                (item.href !== '/' && router.pathname.startsWith(`${item.href}/`))
                  ? 'nav-item active'
                  : 'nav-item'
              }
            >
              <span className="nav-icon">{item.short}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="avatar">{avatar}</div>
          <div>
            <strong>{displayName}</strong>
            <small>{isSystemAdmin ? 'Системийн админ' : roleLabels[role] ?? roleLabels.unassigned}</small>
          </div>
          <button className="logout-button" onClick={signOut}>Гарах</button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <small>UGBB систем</small>
            <strong>{visibleNavigation.find((item) => item.href === router.pathname)?.label ?? 'Нүүр'}</strong>
          </div>
          <div className="topbar-actions">
            <span className="topbar-user">{user.email}</span>
            <button className="logout-top" onClick={signOut}>Гарах</button>
          </div>
        </header>
        {logoutError && <p className="inline-error" role="alert">{logoutError}</p>}
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}
