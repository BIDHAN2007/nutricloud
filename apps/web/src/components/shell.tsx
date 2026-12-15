'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuthStore } from '@/lib/auth-store';
import { api, setAccessToken } from '@/lib/api';
import { disconnectSocket } from '@/lib/socket';
import { useCart, hydrateCart } from '@/lib/cart';
import { clearQueryCache } from '@/hooks/use-query';
import { NotificationsBell } from './notifications-bell';
import { cn } from './ui';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN', 'ACCOUNTANT'] },
  { href: '/patients', label: 'Patients', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN', 'NURSE'] },
  { href: '/menu', label: 'Diet Menu', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN', 'NURSE', 'ACCOUNTANT'] },
  { href: '/orders', label: 'Meal Orders', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN', 'NURSE', 'ACCOUNTANT'] },
  { href: '/admissions', label: 'Admissions', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN', 'NURSE'] },
  { href: '/diet-plans', label: 'Diet Plans', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'SUPER_ADMIN'] },
  { href: '/billing', label: 'Billing', roles: ['HOSPITAL_ADMIN', 'SUPER_ADMIN', 'ACCOUNTANT'] },
  { href: '/staff', label: 'Staff', roles: ['HOSPITAL_ADMIN', 'SUPER_ADMIN'] },
  { href: '/integrations', label: 'Integrations', roles: ['HOSPITAL_ADMIN', 'SUPER_ADMIN'] },
  { href: '/ai', label: 'AI Assistant', roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'SUPER_ADMIN'] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const cartCount = useCart((s) => s.lines.reduce((n, l) => n + l.qty, 0));

  useEffect(() => {
    hydrateCart();
    const saved = localStorage.getItem('nc_theme');
    const prefers = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = saved === 'dark' || (!saved && prefers);
    setDark(isDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('nc_theme', next ? 'dark' : 'light');
  };

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    clearQueryCache();
    setAccessToken(undefined);
    disconnectSocket();
    useAuthStore.getState().logout();
    router.replace('/login');
  };

  const items = NAV.filter((n) => user && n.roles.includes(user.role));
  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-card border-b border-slate-200/60 dark:border-slate-700/60">
        <Link href="/dashboard" className="font-bold text-brand-700">NutriCloud</Link>
        <div className="flex items-center gap-2">
          <NotificationsBell />
          <Link href="/cart" aria-label={`Cart, ${cartCount} items`} className="relative btn-ghost px-3 py-1.5">
            🛒
            {cartCount > 0 ? <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-brand-700 text-white text-[10px] font-bold">{cartCount}</span> : null}
          </Link>
          <button aria-label="Toggle theme" onClick={toggleTheme} className="btn-ghost px-3 py-1.5">{dark ? '☀' : '☾'}</button>
          <button aria-label="Menu" onClick={() => setMenuOpen(!menuOpen)} className="btn-ghost px-3 py-1.5">☰</button>
          <button onClick={logout} className="btn-ghost px-3 py-1.5 text-rose-600">Exit</button>
        </div>
      </header>
      {menuOpen ? (
        <nav className="md:hidden px-4 py-3 bg-card border-b border-slate-200/60 dark:border-slate-700/60 flex flex-col gap-1">
          {items.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className={cn('rounded-xl px-3 py-2.5', pathname.startsWith(n.href) ? 'bg-brand-700 text-white font-semibold' : 'hover:bg-slate-100 dark:hover:bg-slate-800')}>{n.label}</Link>
          ))}
        </nav>
      ) : null}
      <aside className="hidden md:flex md:w-60 flex-col gap-1 p-4 bg-card border-r border-slate-200/60 dark:border-slate-700/60">
        <div className="flex items-center justify-between px-2 py-2">
          <Link href="/dashboard" className="text-xl font-bold text-brand-700">NutriCloud</Link>
          <NotificationsBell />
        </div>
        <p className="text-xs text-slate-400 px-2 pb-2">{user?.role.replaceAll('_', ' ')}</p>
        {items.map((n) => (
          <Link key={n.href} href={n.href} className={cn('rounded-xl px-3 py-2.5 text-sm', pathname.startsWith(n.href) ? 'bg-brand-700 text-white font-semibold' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300')}>{n.label}</Link>
        ))}
        <Link href="/cart" className="relative mx-2 mt-3 rounded-xl bg-brand-700 text-white text-sm font-semibold px-3 py-2.5 text-center hover:bg-brand-800 transition">
          🛒 Cart
          {cartCount > 0 ? (
            <span className="absolute -top-2 -right-2 min-w-6 h-6 px-1.5 grid place-items-center rounded-full bg-white text-brand-800 text-xs font-bold border-2 border-brand-700">{cartCount}</span>
          ) : null}
        </Link>
        <div className="mt-auto flex flex-col gap-2">
          <button onClick={toggleTheme} className="btn-ghost justify-center">{dark ? '☀ Light' : '☾ Dark'}</button>
          <button onClick={logout} className="btn-ghost justify-center text-rose-600 border-rose-200 dark:border-rose-900">Sign out</button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-6 max-w-6xl w-full mx-auto">{children}</main>
    </div>
  );
}
