'use client';
import { useState } from 'react';
import useQueryLike from '@/hooks/use-query';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';

export default function AdmissionsPage() {
  const [status, setStatus] = useState<'ADMITTED' | 'DISCHARGED' | ''>('');
  const [page, setPage] = useState(1);
  const { data, loading, meta: hookMeta } = useQueryLike(`/admissions?page=${page}&pageSize=15` + (status ? `&status=${status}` : ''));
  const rows = (Array.isArray(data) ? data : (data as { data?: unknown[] })?.data ?? []) as { id: string; reason: string; wardType: string; bedNumber: string | null; status: string; admittedAt: string; patient?: { fullName: string; mrn: string }; doctor?: { fullName: string } | null; dietitian?: { fullName: string } | null }[];
  const meta = (hookMeta as { total?: number; totalPages?: number } | null) ?? {};
  const totalPages = Math.max(1, meta.totalPages ?? 1);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Admissions</h1><p className="text-sm text-slate-500">Ward occupancy & assignments{meta.total !== undefined ? ` · ${meta.total} total` : ''}.</p></div>
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {(['', 'ADMITTED', 'DISCHARGED'] as const).map((s) => (
            <button key={s || 'all'} onClick={() => { setStatus(s); setPage(1); }} className={`px-4 py-1.5 rounded-lg text-sm ${status === s ? 'bg-white dark:bg-slate-700 shadow font-medium' : 'text-slate-500'}`}>{s || 'All'}</button>
          ))}
        </div>
      </div>
      {loading ? <Skeleton className="h-48" /> : rows.length ? (
        <Card className="overflow-x-auto p-0"><table className="w-full text-sm min-w-[760px]">
          <thead><tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
            <th className="px-5 py-3 font-medium">Patient</th><th className="px-3 py-3 font-medium">Reason</th><th className="px-3 py-3 font-medium">Ward / Bed</th><th className="px-3 py-3 font-medium">Doctor</th><th className="px-3 py-3 font-medium">Dietitian</th><th className="px-3 py-3 font-medium">Status</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="px-5 py-3 font-medium">{a.patient?.fullName}<p className="text-xs text-slate-400">{a.patient?.mrn}</p></td>
                <td className="px-3 py-3 max-w-xs truncate text-slate-500">{a.reason}</td>
                <td className="px-3 py-3">{a.wardType} {a.bedNumber ? `/ ${a.bedNumber}` : ''}</td>
                <td className="px-3 py-3">{a.doctor?.fullName ?? '—'}</td>
                <td className="px-3 py-3">{a.dietitian?.fullName ?? '—'}</td>
                <td className="px-3 py-3"><StatusBadge status={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table></Card>
      ) : <EmptyState title="No admissions" />}
      {rows.length ? (
        <div className="flex items-center justify-between">
          <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
          <span className="text-sm text-slate-400">Page {page} / {totalPages}</span>
          <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next →</button>
        </div>
      ) : null}
    </div>
  );
}
