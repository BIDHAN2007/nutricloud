'use client';
import { useState } from 'react';
import useQueryLike from '@/hooks/use-query';
import { api } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';
import { useAuthStore } from '@/lib/auth-store';

export default function DietPlansPage() {
  const user = useAuthStore((s) => s.user);
  const { toast, askText } = useUi();
  const [view, setView] = useState<'queue' | 'mine'>('queue');
  const { data, loading, refetch } = useQueryLike(view === 'queue' ? '/diet-plans/pending' : '/diet-plans?pageSize=25');
  const rows = (Array.isArray(data) ? data : (data as { data?: unknown[] })?.data ?? []) as { id: string; title: string; status: string; targetCaloriesKcal: number; dietType: string; patient?: { fullName: string; mrn: string }; author?: { fullName: string }; specialInstructions?: string }[];

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    const patientRow = rows.find((r) => r.id === id);
    const reviewNotes = await askText({
      title: `${decision === 'approve' ? 'Approve' : 'Reject'} diet plan`,
      body: decision === 'approve'
        ? `Confirm approval of "${patientRow?.title}". This makes it clinically active for the patient.`
        : `Reject "${patientRow?.title}" — the dietitian will see your notes and can revise.`,
      placeholder: 'Review notes (clinical rationale)',
      submitLabel: decision === 'approve' ? 'Approve plan' : 'Reject plan',
      minLength: 3,
    });
    if (reviewNotes === null) return;
    const r = await api(`/diet-plans/${id}/${decision}`, { method: 'POST', body: JSON.stringify({ reviewNotes }) });
    if (r.success) {
      toast(`Plan ${decision === 'approve' ? 'approved' : 'rejected'} successfully`, 'success');
      refetch();
    } else {
      toast(r.error?.message ?? 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Diet Plans</h1><p className="text-sm text-slate-500">Approval workflow: draft → submitted → reviewed.</p></div>
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button onClick={() => setView('queue')} className={`px-4 py-1.5 rounded-lg text-sm ${view === 'queue' ? 'bg-white dark:bg-slate-700 shadow font-medium' : 'text-slate-500'}`}>Approval queue</button>
          <button onClick={() => setView('mine')} className={`px-4 py-1.5 rounded-lg text-sm ${view === 'mine' ? 'bg-white dark:bg-slate-700 shadow font-medium' : 'text-slate-500'}`}>All plans</button>
        </div>
      </div>
      {loading ? <Skeleton className="h-40" /> : rows.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((p) => (
            <Card key={p.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2"><h3 className="font-semibold truncate">{p.title}</h3><StatusBadge status={p.status} /></div>
              <p className="text-sm text-slate-500">{p.patient?.fullName} · {p.targetCaloriesKcal} kcal · {p.dietType}</p>
              <p className="text-xs text-slate-400">By {p.author?.fullName ?? '—'}</p>
              {p.specialInstructions ? <p className="text-xs text-slate-500 line-clamp-2">{p.specialInstructions}</p> : null}
              {view === 'queue' && ['DOCTOR', 'HOSPITAL_ADMIN', 'SUPER_ADMIN'].includes(user?.role ?? '') ? (
                <div className="flex gap-2 pt-2">
                  <button className="btn-primary flex-1 justify-center text-sm" onClick={() => decide(p.id, 'approve')}>Approve</button>
                  <button className="btn-ghost flex-1 justify-center text-sm text-rose-600" onClick={() => decide(p.id, 'reject')}>Reject</button>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      ) : <EmptyState title={view === 'queue' ? 'Approval queue is clear' : 'No plans yet'} />}
    </div>
  );
}
