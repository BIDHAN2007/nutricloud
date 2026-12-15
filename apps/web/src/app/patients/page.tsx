'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import useQueryLike from '@/hooks/use-query';
import { api } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';

interface NewPatientDraft {
  fullName: string; mobile: string; dateOfBirth: string; gender: string; bloodGroup: string;
}

const GENDERS = ['MALE', 'FEMALE', 'OTHER'];
const BLOOD_GROUPS = ['UNKNOWN', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function PatientsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('register') === '1') {
      setShowForm(true);
    }
    const onOpen = () => setShowForm(true);
    window.addEventListener('nc:open-register-patient', onOpen);
    return () => window.removeEventListener('nc:open-register-patient', onOpen);
  }, []);
  const [draft, setDraft] = useState<NewPatientDraft>({ fullName: '', mobile: '', dateOfBirth: '', gender: 'OTHER', bloodGroup: 'UNKNOWN' });
  const [submitting, setSubmitting] = useState(false);
  const q = search ? `&search=${encodeURIComponent(search)}` : '';
  const { data, loading, meta: hookMeta, refetch } = useQueryLike(`/patients?page=${page}&pageSize=12${q}`);
  const { toast } = useUi();

  // API envelope: { success, data: PatientRow[], meta: { total, totalPages } }
  const list = (Array.isArray(data) ? data : []) as { id: string; mrn: string; fullName: string; mobile: string; bloodGroup: string; allergies: string[]; chronicConditions: string[] }[];
  const meta = (hookMeta as { total: number; totalPages: number } | null) ?? { total: list.length, totalPages: 1 };

  const valid = draft.fullName.trim().length >= 2 && /^[6-9]\d{9}$/.test(draft.mobile) && /^\d{4}-\d{2}-\d{2}$/.test(draft.dateOfBirth);

  const submit = async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    const r = await api('/patients', { method: 'POST', body: JSON.stringify({ ...draft, allergies: [], chronicConditions: [] }) });
    setSubmitting(false);
    if (r.success) {
      toast('Patient registered', 'success');
      setShowForm(false);
      setDraft({ fullName: '', mobile: '', dateOfBirth: '', gender: 'OTHER', bloodGroup: 'UNKNOWN' });
      refetch();
    } else {
      toast(r.error?.message ?? 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Patients</h1>
          <p className="text-sm text-slate-500">{meta.total} on record</p>
        </div>
        <button className="btn-primary" onClick={() => setShowForm(true)}>+ Register patient</button>
      </div>
      <input className="input max-w-md" placeholder="Search by name, MRN or mobile…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search patients" />
      <Card className="overflow-x-auto p-0">
        {loading ? (
          <div className="p-5 space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.length ? (
          <table className="w-full text-sm min-w-[720px]">
            <thead><tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-5 py-3 font-medium">Patient</th><th className="px-3 py-3 font-medium">MRN</th><th className="px-3 py-3 font-medium">Mobile</th><th className="px-3 py-3 font-medium">Blood</th><th className="px-3 py-3 font-medium">Conditions</th><th />
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-medium">{p.fullName}</td>
                  <td className="px-3 py-3 text-slate-500">{p.mrn}</td>
                  <td className="px-3 py-3">{p.mobile}</td>
                  <td className="px-3 py-3">{p.bloodGroup}</td>
                  <td className="px-3 py-3 text-xs text-slate-500 max-w-xs truncate">{p.chronicConditions.join(', ') || '—'}</td>
                  <td className="px-3 py-3"><Link className="text-brand-600 dark:text-brand-400 font-medium" href={`/patients/${p.id}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState title="No patients match" hint="Try a different search." />}
      </Card>
      <div className="flex items-center justify-between">
        <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
        <span className="text-sm text-slate-400">Page {page} / {Math.max(1, meta.totalPages ?? 1)}</span>
        <button className="btn-ghost" disabled={page >= (meta.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next →</button>
      </div>

      {/* Register patient modal */}
      {showForm ? (
        <div
          className="fixed inset-0 z-[110] grid place-items-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto"
          role="dialog" aria-modal="true" aria-label="Register patient"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}
        >
          <div className="card w-full max-w-md !p-6 space-y-4 my-8">
            <h3 className="text-lg font-semibold">Register patient</h3>
            <div className="space-y-3">
              <input className="input w-full" placeholder="Full name" value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} autoFocus />
              <input className="input w-full" placeholder="Mobile (10-digit Indian)" inputMode="numeric" value={draft.mobile} onChange={(e) => setDraft({ ...draft, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
              <input className="input w-full" type="date" value={draft.dateOfBirth} onChange={(e) => setDraft({ ...draft, dateOfBirth: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <select className="input w-full" value={draft.gender} onChange={(e) => setDraft({ ...draft, gender: e.target.value })} aria-label="Gender">
                  {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <select className="input w-full" value={draft.bloodGroup} onChange={(e) => setDraft({ ...draft, bloodGroup: e.target.value })} aria-label="Blood group">
                  {BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <p className="text-xs text-slate-400">Allergies and chronic conditions can be added from the patient detail page after registration.</p>
            </div>
            <div className="flex gap-2 justify-end">
              <button className="btn-ghost text-sm" onClick={() => setShowForm(false)}>Cancel</button>
              <button className="btn-primary text-sm" disabled={!valid || submitting} onClick={submit}>
                {submitting ? 'Registering…' : 'Register'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
