'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shell';
import { useAuthStore } from '@/lib/auth-store';

/**
 * Cart is a protected section (V2.4, audit FE #3): same guard as the other
 * sections — hydrate the session store, redirect to /login when signed out.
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
