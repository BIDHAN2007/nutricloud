'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useAuthStore } from '@/lib/auth-store';

/**
 * Header CTA for the public landing: "Choose Role" for visitors,
 * "Open dashboard" once a persisted session exists.
 */
export function SessionNav() {
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated) useAuthStore.getState().hydrate();
  }, [hydrated]);

  return user
    ? <Link href="/dashboard" className="btn-primary">Open dashboard</Link>
    : <Link href="/choose-role" className="btn-primary">Choose Role</Link>;
}
