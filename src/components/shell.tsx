'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { PeriodLink as Link, SelectedPeriod } from './period-context';
import { PeriodSelect } from './period-select';
import { selectPeriodAction } from '@/app/actions';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Receipt,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  ShieldCheck,
  Search,
  Menu,
  Moon,
  Sun,
  LogOut,
  X,
} from 'lucide-react';
import { logoutAction } from '@/app/actions';
import type { User } from '@/server/auth';
const links = [
  { href: '/', label: 'Overview', icon: LayoutDashboard, paths: ['/'] },
  { href: '/students', label: 'Students', icon: Users, paths: ['/students', '/guardians'] },
  { href: '/billing', label: 'Fees', icon: Receipt, paths: ['/billing', '/arrears'] },
  { href: '/payments', label: 'Payments', icon: Wallet, paths: ['/payments'] },
  { href: '/reports', label: 'Reports', icon: ChartNoAxesCombined, paths: ['/reports'] },
];
export function Shell({
  children,
  user,
  schoolName,
  demo,
  periodId,
  periods,
}: {
  children: ReactNode;
  user: User;
  schoolName: string;
  demo: boolean;
  periodId: string;
  periods: { id: string; name: string }[];
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const requestedPeriod = search.get('period');
  const selected =
    periods.find((p) => p.id === requestedPeriod) ?? periods.find((p) => p.id === periodId);
  const selectedId = selected?.id || '';
  const [periodError, setPeriodError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1000px)');
    const update = () => {
      setMobile(media.matches);
      if (!media.matches) {
        drawer.current?.close();
        setDrawerOpen(false);
      }
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (
      !requestedPeriod ||
      requestedPeriod === periodId ||
      !periods.some((p) => p.id === requestedPeriod)
    )
      return;
    let active = true;
    selectPeriodAction(requestedPeriod)
      .then((result) => {
        if (active) setPeriodError(result.error || '');
      })
      .catch(() => {
        if (active)
          setPeriodError('Could not remember this academic period. Select it again to retry.');
      });
    return () => {
      active = false;
    };
  }, [requestedPeriod, periodId, periods]);
  const drawer = useRef<HTMLDialogElement>(null);
  const [dark, setDark] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem('schoolledger-theme') === 'dark';
    setDark(saved);
    document.documentElement.dataset.theme = saved ? 'dark' : 'light';
  }, []);
  useEffect(() => {
    drawer.current?.close();
    setDrawerOpen(false);
  }, [pathname, search]);
  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? 'dark' : 'light';
    localStorage.setItem('schoolledger-theme', next ? 'dark' : 'light');
  };
  const initials = user.name
    .split(' ')
    .map((s) => s[0])
    .slice(0, 2)
    .join('');
  const nav = (
    <>
      <Link className="brand" href="/">
        <span className="brand-icon">S</span>SchoolLedger
      </Link>
      <div className="school-picker">
        <span className="school-avatar">
          {schoolName
            .split(' ')
            .map((s) => s[0])
            .slice(0, 2)
            .join('')}
        </span>
        <div>
          <strong>{schoolName}</strong>
          <small>School workspace</small>
        </div>
      </div>
      <p className="nav-label">WORKSPACE</p>
      <nav aria-label="Main navigation">
        {links.map(({ href, label, icon: Icon, paths }) => {
          const active = paths.some((path) =>
            path === '/' ? pathname === '/' : pathname.startsWith(path),
          );
          return (
            <Link
              key={href}
              className={`nav-link ${active ? 'active' : ''}`}
              href={href}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} />
              {label}
            </Link>
          );
        })}
        <details
          className="admin-navigation"
          open={['/academics', '/settings', '/audit'].some((path) => pathname.startsWith(path))}
        >
          <summary>
            <Settings size={20} />
            Administration
          </summary>
          <div>
            {[
              { href: '/academics', label: 'School setup', icon: GraduationCap },
              {
                href: '/settings',
                label: user.role === 'ADMIN' ? 'Staff & access' : 'Account',
                icon: Settings,
              },
              ...(user.role === 'ADMIN'
                ? [{ href: '/audit', label: 'Activity', icon: ShieldCheck }]
                : []),
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                className={`nav-link ${pathname.startsWith(href) ? 'active' : ''}`}
                href={href}
                aria-current={pathname.startsWith(href) ? 'page' : undefined}
              >
                <Icon size={17} />
                {label}
              </Link>
            ))}
          </div>
        </details>
      </nav>
      <div className="sidebar-bottom">
        <div className="term-card">
          <span className="term-dot" />
          <strong>{selected?.name || 'Set up an academic period'}</strong>
          <p>Selected academic period</p>
        </div>
        <div className="profile">
          <span className="avatar admin">{initials}</span>
          <div>
            <strong>{user.name}</strong>
            <small>
              {user.role === 'ADMIN'
                ? 'Administrator'
                : user.role === 'FINANCE'
                  ? 'Finance officer'
                  : 'Read-only access'}
            </small>
          </div>
          <form action={logoutAction}>
            <button className="icon-button" aria-label="Sign out">
              <LogOut size={17} />
            </button>
          </form>
        </div>
      </div>
    </>
  );
  return (
    <SelectedPeriod.Provider value={selectedId}>
      <div className={collapsed ? 'app sidebar-collapsed' : 'app'}>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <aside id="desktop-navigation" className="sidebar">
          {nav}
        </aside>
        <dialog
          id="mobile-navigation"
          className="mobile-nav"
          ref={drawer}
          aria-label="Main navigation"
          onClose={() => setDrawerOpen(false)}
        >
          <button
            className="icon-button drawer-close"
            onClick={() => drawer.current?.close()}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
          {nav}
        </dialog>
        <div className="workspace">
          <header className="topbar">
            <div className="top-left">
              <button
                className="icon-button"
                aria-label="Toggle navigation"
                aria-expanded={mobile ? drawerOpen : !collapsed}
                aria-controls={mobile ? 'mobile-navigation' : 'desktop-navigation'}
                onClick={() => {
                  if (innerWidth <= 1000) {
                    drawer.current?.showModal();
                    setDrawerOpen(true);
                  } else setCollapsed(!collapsed);
                }}
              >
                <Menu size={20} />
              </button>
              <form className="global-search" action="/students">
                <Search size={20} />
                <input type="hidden" name="period" value={selectedId} />
                <input
                  name="q"
                  placeholder="Search students by name or ID…"
                  aria-label="Search students"
                />
                <button className="search-submit" type="submit" aria-label="Search students">
                  <Search size={16} />
                </button>
              </form>
            </div>
            <div className="top-actions">
              {periods.length > 0 && <PeriodSelect periods={periods} value={selectedId} />}
              {demo && <span className="preview-pill">Demo school</span>}
              <button
                className="icon-button"
                onClick={toggleTheme}
                aria-label={dark ? 'Use light theme' : 'Use dark theme'}
              >
                {dark ? <Sun size={19} /> : <Moon size={19} />}
              </button>
              <span className="header-divider" />
              <span className="avatar admin">{initials}</span>
            </div>
          </header>
          <main id="main">
            {periodError && (
              <p className="alert error" role="alert">
                {periodError}
              </p>
            )}
            {demo && (
              <div className="demo-banner">
                Demo school · Records are fictional. Changes are saved to your configured database.
              </div>
            )}
            {children}
            <footer className="page-footer">
              <span>SchoolLedger · School finance, clearly organized.</span>
              <span>Secure workspace · {new Date().getFullYear()}</span>
            </footer>
          </main>
        </div>
      </div>
    </SelectedPeriod.Provider>
  );
}
