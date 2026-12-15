'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { SessionUser } from '@/lib/auth-store';
import { ApkAccountSheet, ApkMessagesSheet, type NotificationItem } from './apk-overlays';
import { cn } from './ui';

export interface ApkNavItem {
  href: string;
  label: string;
  roles: string[];
}

export function ApkShell({
  children,
  user,
  navItems,
  cartCount,
  dark,
  toggleTheme,
  logout,
}: {
  children: React.ReactNode;
  user: SessionUser | null;
  navItems: ApkNavItem[];
  cartCount: number;
  dark: boolean;
  toggleTheme: () => void;
  logout: () => Promise<void>;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheet, setSheet] = useState<'none' | 'messages' | 'account'>('none');
  const [unread, setUnread] = useState(0);
  const [messages, setMessages] = useState<NotificationItem[]>([]);
  const [loadingMsg, setLoadingMsg] = useState(false);

  const loadUnread = async () => {
    const r = await api<{ count: number }>('/notifications/unread-count').catch(() => null);
    if (r?.success && r.data) setUnread(r.data.count ?? 0);
  };

  useEffect(() => {
    void loadUnread();
    const timer = setInterval(() => void loadUnread(), 45_000);
    return () => clearInterval(timer);
  }, []);

  const openMessages = async () => {
    if (sheet === 'messages') { setSheet('none'); return; }
    setSheet('messages');
    setLoadingMsg(true);
    const r = await api<NotificationItem[]>('/notifications?page=1&pageSize=15').catch(() => null);
    setLoadingMsg(false);
    if (r?.success && Array.isArray(r.data)) setMessages(r.data);
  };

  const markRead = async (id: string) => {
    const r = await api(`/notifications/${id}/read`, { method: 'POST' }).catch(() => null);
    if (r?.success) {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, readAt: m.readAt ?? new Date().toISOString() } : m)));
      setUnread((c) => Math.max(0, c - 1));
    }
  };

  const markAllRead = async () => {
    const r = await api('/notifications/read-all', { method: 'POST' }).catch(() => null);
    if (r?.success) {
      setMessages((prev) => prev.map((m) => ({ ...m, readAt: m.readAt ?? new Date().toISOString() })));
      setUnread(0);
    }
  };

  const onRegisterPatient = () => {
    setDrawerOpen(false);
    setSheet('none');
    if (pathname === '/patients') window.dispatchEvent(new CustomEvent('nc:open-register-patient'));
    else router.push('/patients?register=1');
  };

  const order = ['/menu', '/orders', '/admissions', '/diet-plans', '/patients', '/dashboard', '/billing', '/staff', '/integrations', '/ai'];
  const drawerItems = [...navItems].sort((a, b) => order.indexOf(a.href) - order.indexOf(b.href));

  return (
    <div className="h-dvh w-full max-w-full overflow-hidden flex flex-col bg-surface text-slate-900 dark:text-slate-100 select-none">
      {/* Upper Bar: Three-bar -> Logo & Name -> + Register Patient, Cart, Theme toggle */}
      <header className="h-14 shrink-0 px-3 flex items-center justify-between gap-2 bg-card border-b border-slate-200 dark:border-slate-800 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-surface active:scale-95 transition">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <Link href="/dashboard" className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/nutricloud-icon.png" alt="NutriCloud" className="h-8 w-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200/80 shrink-0" />
            <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white truncate">NutriCloud</span>
          </Link>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" aria-label="Register patient" title="Register patient" onClick={onRegisterPatient} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-surface text-brand-700 dark:text-teal-300 active:scale-95 transition">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M16 11h6" /></svg>
          </button>
          <Link href="/cart" aria-label={`Cart, ${cartCount} items`} onClick={() => setSheet('none')} className="relative grid h-9 w-9 place-items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-surface active:scale-95 transition">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.5" /><circle cx="17" cy="20" r="1.5" /><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6" /></svg>
            {cartCount > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-brand-700 text-white text-[10px] font-bold">{cartCount}</span>}
          </Link>
          <button type="button" aria-label="Toggle theme" onClick={toggleTheme} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-surface text-base active:scale-95 transition">
            {dark ? '☀' : '☾'}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 min-w-0 w-full max-w-full apk-scroll px-3.5 py-4 pb-24 select-text">
        <div className="min-w-0 w-full max-w-full overflow-x-hidden">{children}</div>
      </main>

      {/* Floating AI Assistant above right side of bottom bar */}
      {pathname !== '/ai' && (
        <Link href="/ai" aria-label="Open AI Assistant" onClick={() => { setDrawerOpen(false); setSheet('none'); }} className="fixed right-4 bottom-20 z-40 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#14555C] to-emerald-600 text-white shadow-xl border-2 border-white/80 dark:border-slate-800 active:scale-95 transition">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="4" y="8" width="16" height="11" rx="4" />
            <path d="M12 4v4" />
            <circle cx="9" cy="13" r="1" fill="currentColor" />
            <circle cx="15" cy="13" r="1" fill="currentColor" />
            <path d="M9 16c1 .8 2 .8 3 .8s2 0 3-.8" />
          </svg>
        </Link>
      )}

      {/* Bottom Bar: Home, Message, Account */}
      <nav aria-label="Bottom navigation" className="h-16 shrink-0 grid grid-cols-3 bg-card border-t border-slate-200 dark:border-slate-800 z-30">
        <Link href="/dashboard" onClick={() => setSheet('none')} className={cn('flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition', sheet === 'none' && pathname.startsWith('/dashboard') ? 'text-brand-700 dark:text-brand-300 font-semibold' : 'text-slate-500 dark:text-slate-400')}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" /></svg>
          <span>Home</span>
        </Link>
        <button type="button" onClick={openMessages} className={cn('relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition', sheet === 'messages' ? 'text-brand-700 dark:text-brand-300 font-semibold' : 'text-slate-500 dark:text-slate-400')}>
          <div className="relative">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
            {unread > 0 && <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 grid place-items-center rounded-full bg-rose-600 text-white text-[9px] font-bold">{unread > 99 ? '99+' : unread}</span>}
          </div>
          <span>Message</span>
        </button>
        <button type="button" onClick={() => setSheet((s) => (s === 'account' ? 'none' : 'account'))} className={cn('flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition', sheet === 'account' ? 'text-brand-700 dark:text-brand-300 font-semibold' : 'text-slate-500 dark:text-slate-400')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/nutricloud-icon.png" alt="" className="h-5 w-5 rounded-full object-contain bg-white border border-slate-300 dark:border-slate-600" />
          <span>Account</span>
        </button>
      </nav>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button type="button" aria-label="Close menu" className="fixed inset-0 bg-slate-950/55" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 w-72 max-w-[82vw] h-full bg-card border-r border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
            <div className="bg-gradient-to-br from-[#14555C] to-[#1D7A72] text-white p-4 flex items-start justify-between gap-2">
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/img/nutricloud-icon.png" alt="NutriCloud" className="h-9 w-9 rounded-xl bg-white p-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-bold text-base leading-tight truncate">NutriCloud</p>
                    <p className="text-[11px] text-teal-100 truncate">Clinical Nutrition System</p>
                  </div>
                </div>
                <p className="text-xs text-white/90 truncate">{user?.fullName ?? user?.role.replaceAll('_', ' ') ?? 'Care Team'}</p>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} className="h-8 w-8 rounded-lg grid place-items-center text-white/80 hover:bg-white/10">✕</button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {drawerItems.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => { setDrawerOpen(false); setSheet('none'); }} className={cn('block rounded-xl px-3.5 py-2.5 text-sm transition', pathname.startsWith(item.href) ? 'bg-brand-700 text-white font-semibold' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800')}>
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => void logout()} className="w-full rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 py-2.5 text-sm font-semibold">Sign out</button>
            </div>
          </div>
        </div>
      )}
      <ApkMessagesSheet open={sheet === 'messages'} onClose={() => setSheet('none')} unread={unread} loading={loadingMsg} messages={messages} markRead={markRead} markAllRead={markAllRead} />
      <ApkAccountSheet open={sheet === 'account'} onClose={() => setSheet('none')} user={user} dark={dark} toggleTheme={toggleTheme} logout={logout} />
    </div>
  );
}
