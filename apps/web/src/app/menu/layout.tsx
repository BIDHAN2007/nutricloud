'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { useAuthStore } from '@/lib/auth-store';

/**
 * Shared protected layout for all app sections. On mount it hydrates the
 * session store from storage (persisted user + token). No user after
 * hydration -> redirect to /login. Data protection stays at the API layer.
 */
export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, hydrated } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (!hydrated) {
      useAuthStore.getState().hydrate();
    }
  }, [hydrated]);

  useEffect(() => {
    if (hydrated && !useAuthStore.getState().user) {
      router.replace('/login');
    }
  }, [hydrated, user, router]);

  if (!hydrated || !user) return null;
  return <AppShell>{children}</AppShell>;
}
