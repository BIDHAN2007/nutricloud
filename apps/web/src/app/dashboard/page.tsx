'use client';
import Link from 'next/link';
import useQueryLike from '@/hooks/use-query';
import { useAuthStore } from '@/lib/auth-store';
import { Card, Stat, StatusBadge, Skeleton, EmptyState } from '@/components/ui';

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data: stats, loading: ls } = useQueryLike('/analytics/dashboard');
  const { data: pending, loading: lp } = useQueryLike('/diet-plans/pending');
  const { data: admissions } = useQueryLike('/admissions?limit=5&status=ADMITTED');

  const isAdmin = user?.role === 'HOSPITAL_ADMIN' || user?.role === 'SUPER_ADMIN';
  const title = isAdmin ? 'Hospital Admin Dashboard' : 'Clinical Dietitian Dashboard';
  const subtitle = isAdmin
    ? `Welcome back${user?.fullName ? `, ${user.fullName}` : ''} · Ward occupancy, billing & kitchen approvals.`
    : `Welcome back${user?.fullName ? `, ${user.fullName}` : ''} · Patient nutrition plans, consults & meal orders.`;

  const activeAdmissions = Array.isArray(admissions) ? admissions : [];
  const pendingPlans = Array.isArray(pending) ? pending : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={isAdmin ? '/staff' : '/diet-plans'} className="btn-primary text-sm">
            {isAdmin ? 'Manage staff' : 'Diet plans'}
          </Link>
          <Link href="/menu" className="btn-ghost text-sm">
            Order meals
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {ls ? <Skeleton className="h-28" /> : <Stat label="Active admissions" value={(stats as { activeAdmissions?: number })?.activeAdmissions ?? 0} tone="info" />}
        {lp ? <Skeleton className="h-28" /> : <Stat label="Pending approvals" value={(stats as { pendingApprovals?: number })?.pendingApprovals ?? 0} tone="warn" />}
        <Stat label="Patients total" value={(stats as { patientsTotal?: number })?.patientsTotal ?? 0} />
        <Stat label="Revenue (₹)" value={`₹${((stats as { revenueTotalInr?: number })?.revenueTotalInr ?? 0).toLocaleString('en-IN')}`} tone="good" />
        <Stat label="Dietitians on duty" value={(stats as { dietitiansActive?: number })?.dietitiansActive ?? 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">Approval queue</h2>
            <Link href="/diet-plans" className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline">
              View all
            </Link>
          </div>
          {lp ? <Skeleton className="h-24" /> : pendingPlans.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(pendingPlans as { id: string; title: string; status: string; patient?: { fullName: string }; author?: { fullName: string } }[]).map((p) => (
                <li key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate text-slate-900 dark:text-slate-100">{p.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{p.patient?.fullName} · by {p.author?.fullName}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No pending approvals" hint="Diet plans appear here after dietitians submit them." />}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">Active ward admissions</h2>
            <Link href="/admissions" className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline">
              Open board
            </Link>
          </div>
          {activeAdmissions.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(activeAdmissions as { id: string; ward: string; bedNumber: string; dietType?: string; status: string; patient?: { fullName: string } }[]).map((a) => (
                <li key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate text-slate-900 dark:text-slate-100">{a.patient?.fullName ?? 'Patient'}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {a.ward} · Bed {a.bedNumber}{a.dietType ? ` · ${a.dietType}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No active admissions" hint="Admitted patients show here with ward & diet type." />}
        </Card>
      </div>
    </div>
  );
}
