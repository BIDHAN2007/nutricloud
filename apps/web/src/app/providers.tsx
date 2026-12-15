'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));
  useEffect(() => {
    const h = () => { if (location.pathname !== '/login') location.href = '/login?expired=1'; };
    window.addEventListener('nc:session-expired', h);
    return () => window.removeEventListener('nc:session-expired', h);
  }, []);
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
