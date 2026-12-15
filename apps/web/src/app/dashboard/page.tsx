'use client';
import useQueryLike from '@/hooks/use-query';
import { Card, Stat, StatusBadge, Skeleton, EmptyState } from '@/components/ui';

export default function DashboardPage() {
  const { data: stats, loading: ls } = useQueryLike('/analytics/dashboard');
  const { data: pending, loading: lp } = useQueryLike('/diet-plans/pending');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Operations Dashboard</h1>
        <p className="text-sm text-slate-500">Live overview · updates arrive in real time.</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {ls ? <Skeleton className="h-28" /> : <Stat label="Active admissions" value={(stats as { activeAdmissions?: number })?.activeAdmissions ?? 0} tone="info" />}
        {lp ? <Skeleton className="h-28" /> : <Stat label="Pending approvals" value={(stats as { pendingApprovals?: number })?.pendingApprovals ?? 0} tone="warn" />}
        <Stat label="Patients total" value={(stats as { patientsTotal?: number })?.patientsTotal ?? 0} />
        <Stat label="Revenue (₹)" value={`₹${((stats as { revenueTotalInr?: number })?.revenueTotalInr ?? 0).toLocaleString('en-IN')}`} tone="good" />
        <Stat label="Dietitians on duty" value={(stats as { dietitiansActive?: number })?.dietitiansActive ?? 0} />
      </div>
      <Card>
        <h2 className="font-semibold mb-3">Approval queue</h2>
        {lp ? <Skeleton className="h-24" /> : (pending as unknown[])?.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {(pending as { id: string; title: string; status: string; patient?: { fullName: string }; author?: { fullName: string } }[]).map((p) => (
              <li key={p.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{p.title}</p>
                  <p className="text-xs text-slate-400">{p.patient?.fullName} · by {p.author?.fullName}</p>
                </div>
                <StatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No pending approvals" hint="Diet plans appear here after dietitians submit them." />}
      </Card>
    </div>
  );
}
