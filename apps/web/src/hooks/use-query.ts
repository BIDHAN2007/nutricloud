'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Lightweight query hook bound to TanStack cache; invalidation via WS events. */
export function useQueryLike<T = unknown>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api<T>(path).then((r) => {
      if (!live) return;
      if (r.success) { setData((r.data ?? null) as T); setMeta((r.meta ?? null) as Record<string, unknown> | null); setError(null); }
      else setError(r.error?.message ?? 'Failed');
    }).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [path, tick]);

  /** Re-run the query (used after mutations so lists update without reload). */
  const refetch = useCallback(() => setTick((t) => t + 1), []);

  return { data, meta, loading, error, setData, refetch };
}
const useSWRVLike = useQueryLike;
export default useSWRVLike;
