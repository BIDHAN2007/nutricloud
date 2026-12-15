'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface CacheEntry {
  data: unknown;
  meta: Record<string, unknown> | null;
  ts: number;
}

const CACHE = new Map<string, CacheEntry>();
const STALE_MS = 20_000;

export function clearQueryCache(): void {
  CACHE.clear();
}

export function invalidateQueryPrefix(prefix: string): void {
  for (const key of CACHE.keys()) {
    if (key.startsWith(prefix)) CACHE.delete(key);
  }
}

/**
 * Stale-While-Revalidate query hook: renders cached board data in 0ms when
 * switching pages and silently refreshes stale entries in the background.
 */
export function useQueryLike<T = unknown>(path: string) {
  const cached = CACHE.get(path);
  const [data, setData] = useState<T | null>(() => (cached ? (cached.data as T) : null));
  const [meta, setMeta] = useState<Record<string, unknown> | null>(() => cached?.meta ?? null);
  const [loading, setLoading] = useState<boolean>(() => !cached);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    const hit = CACHE.get(path);
    if (hit) {
      setData(hit.data as T);
      setMeta(hit.meta);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const force = tick > 0;
    const isFresh = hit && Date.now() - hit.ts < STALE_MS;
    if (isFresh && !force) return () => { live = false; };

    api<T>(path)
      .then((r) => {
        if (!live) return;
        if (r.success) {
          const nextData = (r.data ?? null) as T;
          const nextMeta = (r.meta ?? null) as Record<string, unknown> | null;
          CACHE.set(path, { data: nextData, meta: nextMeta, ts: Date.now() });
          setData(nextData);
          setMeta(nextMeta);
          setError(null);
        } else {
          setError(r.error?.message ?? 'Failed');
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => { live = false; };
  }, [path, tick]);

  /** Force a fresh fetch (used after mutations so lists update immediately). */
  const refetch = useCallback(() => {
    CACHE.delete(path);
    setTick((t) => t + 1);
  }, [path]);

  return { data, meta, loading, error, setData, refetch };
}
const useSWRVLike = useQueryLike;
export default useSWRVLike;
