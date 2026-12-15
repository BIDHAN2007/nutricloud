'use client';
import { use } from 'react';
import useQueryLike from '@/hooks/use-query';
import { Card, Skeleton, StatusBadge, EmptyState } from '@/components/ui';

export default function PatientDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading } = useQueryLike(`/patients/${id}`);
  const p = data as { fullName?: string; mrn?: string; allergies?: string[]; chronicConditions?: string[]; admissions?: { id: string; reason: string; wardType: string; status: string; admittedAt: string; doctor?: { fullName: string }; dietitian?: { fullName: string } }[]; dietPlans?: { id: string; title: string; status: string }[]; assessments?: { id: string; bmi: number; clinicalCondition: string }[] } | null;
  if (loading) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-48" /></div>;
  if (!p?.fullName) return <EmptyState title="Patient not found" />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{p.fullName}</h1>
        <p className="text-sm text-slate-500">MRN {p.mrn}</p>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        <Card><h3 className="font-semibold mb-2 text-sm">Allergies</h3>{p.allergies?.length ? <ul className="text-sm list-disc pl-5 text-rose-600">{p.allergies.map((a) => <li key={a}>{a}</li>)}</ul> : <p className="text-sm text-slate-400">None documented</p>}</Card>
        <Card><h3 className="font-semibold mb-2 text-sm">Chronic conditions</h3>{p.chronicConditions?.length ? <ul className="text-sm list-disc pl-5">{p.chronicConditions.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="text-sm text-slate-400">—</p>}</Card>
        <Card><h3 className="font-semibold mb-2 text-sm">Latest assessments</h3>{p.assessments?.length ? <ul className="text-sm space-y-1">{p.assessments.slice(0, 3).map((a) => <li key={a.id}>BMI {a.bmi} · {a.clinicalCondition}</li>)}</ul> : <p className="text-sm text-slate-400">No assessments yet</p>}</Card>
      </div>
      <Card>
        <h3 className="font-semibold mb-3">Admissions</h3>
        {p.admissions?.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {p.admissions.map((a) => (
              <li key={a.id} className="py-3">
                <div className="flex items-center justify-between gap-3"><p className="font-medium">{a.reason}</p><StatusBadge status={a.status} /></div>
                <p className="text-xs text-slate-400 mt-1">{a.wardType} · {new Date(a.admittedAt).toLocaleDateString('en-IN')} · Dr. {a.doctor?.fullName ?? '—'} · Dietitian {a.dietitian?.fullName ?? '—'}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-400">No admissions on record.</p>}
      </Card>
    </div>
  );
}
