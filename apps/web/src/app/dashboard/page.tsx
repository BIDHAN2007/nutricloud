'use client';
import Link from 'next/link';
import useQueryLike from '@/hooks/use-query';
import { useAuthStore } from '@/lib/auth-store';
import { useIsApk } from '@/lib/use-apk';
import { Card, Stat, StatusBadge, Skeleton, EmptyState } from '@/components/ui';

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const isApk = useIsApk();
  const { data: stats, loading: ls } = useQueryLike('/analytics/dashboard');
  const { data: pending, loading: lp } = useQueryLike('/diet-plans/pending');
  const { data: admissions, loading: la } = useQueryLike('/admissions?limit=6&status=ADMITTED');
  const { meta: patientsMeta } = useQueryLike('/patients?page=1&pageSize=1');

  const isAdmin = user?.role === 'HOSPITAL_ADMIN' || user?.role === 'SUPER_ADMIN';
  const title = isApk ? (isAdmin ? 'NutriCloud Admin Portal' : 'NutriCloud Clinical Portal') : (isAdmin ? 'Hospital Admin Dashboard' : 'Clinical Dietitian Dashboard');
  const subtitle = isApk
    ? `Hello, ${user?.fullName ?? 'Care Team'} · ${user?.role.replaceAll('_', ' ') ?? 'Ward Care'}`
    : isAdmin
      ? `Welcome back${user?.fullName ? `, ${user.fullName}` : ''} · Ward occupancy, billing & kitchen approvals.`
      : `Welcome back${user?.fullName ? `, ${user.fullName}` : ''} · Patient nutrition plans, consults & meal orders.`;

  const activeAdmissions = Array.isArray(admissions) ? admissions : [];
  const pendingPlans = Array.isArray(pending) ? pending : [];
  const statsObj = (stats ?? {}) as { activeAdmissions?: number; pendingApprovals?: number; patientsTotal?: number; revenueTotalInr?: number; dietitiansActive?: number };
  const admittedCount = statsObj.activeAdmissions ?? activeAdmissions.length;
  const pendingCount = statsObj.pendingApprovals ?? pendingPlans.length;
  const patientsCount = statsObj.patientsTotal ?? (patientsMeta as { total?: number } | null)?.total ?? 0;

  return (
    <div className="space-y-6 min-w-0 w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className={isApk ? 'text-xl font-extrabold text-brand-700' : 'text-2xl font-bold text-slate-900 dark:text-white'}>{title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
        </div>
        {!isApk && (
          <div className="flex flex-wrap gap-2">
            <Link href={isAdmin ? '/staff' : '/diet-plans'} className="btn-primary text-sm">
              {isAdmin ? 'Manage staff' : 'Diet plans'}
            </Link>
            <Link href="/menu" className="btn-ghost text-sm">
              Order meals
            </Link>
          </div>
        )}
      </div>

      <div className={isApk ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-2 lg:grid-cols-5 gap-4'}>
        {ls && la ? <Skeleton className="h-24" /> : <Stat label={isApk ? 'Admitted Patients' : 'Active admissions'} value={admittedCount} tone="info" className={isApk ? 'border-sky-200 bg-sky-50/75 !p-4' : undefined} />}
        {lp ? <Skeleton className="h-24" /> : <Stat label={isApk ? 'Pending Approvals' : 'Pending approvals'} value={pendingCount} tone="warn" className={isApk ? 'border-amber-200 bg-amber-50/80 !p-4' : undefined} />}
        <Stat label={isApk ? 'Patients Total' : 'Patients total'} value={patientsCount} className={isApk ? 'border-emerald-200 bg-emerald-50/75 !p-4' : undefined} />
        {!isApk && <Stat label="Revenue (₹)" value={`₹${(statsObj.revenueTotalInr ?? 0).toLocaleString('en-IN')}`} tone="good" />}
        <Stat label={isApk ? 'Schedule Items' : 'Dietitians on duty'} value={isApk ? activeAdmissions.length : (statsObj.dietitiansActive ?? 0)} tone="good" className={isApk ? 'border-teal-200 bg-teal-50/75 !p-4' : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 min-w-0">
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
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-semibold text-slate-900 dark:text-white truncate">{isApk ? "Today's Ward Schedule" : 'Active ward admissions'}</h2>
            <Link href="/admissions" className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline shrink-0">
              {isApk ? 'View All' : 'Open board'}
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
