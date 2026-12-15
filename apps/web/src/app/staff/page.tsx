'use client';
import { useState } from 'react';
import useQueryLike from '@/hooks/use-query';
import { api } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';

interface StaffRow {
  id: string;
  fullName: string;
  role: string;
  department: string | null;
  designation: string | null;
  employeeCode: string | null;
  isActive: boolean;
  activeAdmissions?: number;
  plansAuthored?: number;
  authIdentity?: { email: string | null; mobile: string | null } | null;
}

const ROLES = ['', 'DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'NURSE', 'ACCOUNTANT', 'HOSPITAL_ADMIN'] as const;

export default function StaffPage() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const { toast, confirm, askText } = useUi();

  const q = `${search ? `&search=${encodeURIComponent(search)}` : ''}${role ? `&role=${encodeURIComponent(role)}` : ''}`;
  const { data, loading, meta: hookMeta, refetch } = useQueryLike(`/staff?page=${page}&pageSize=15${q}`);

  const rows = (Array.isArray(data) ? data : []) as StaffRow[];
  const meta = (hookMeta as { total?: number; totalPages?: number } | null) ?? { total: rows.length, totalPages: 1 };
  const totalPages = Math.max(1, meta.totalPages ?? 1);

  const editDepartment = async (u: StaffRow) => {
    const dept = await askText({
      title: `Update department for ${u.fullName}`,
      body: `Current: ${u.department ?? 'None'}`,
      placeholder: 'e.g. Clinical Nutrition',
      submitLabel: 'Save',
      minLength: 2,
    });
    if (!dept) return;
    const r = await api(`/staff/${u.id}`, { method: 'PATCH', body: JSON.stringify({ department: dept }) });
    if (r.success) {
      toast('Department updated', 'success');
      refetch();
    } else {
      toast(r.error?.message ?? 'Update failed', 'error');
    }
  };

  const toggleActive = async (u: StaffRow) => {
    const ok = await confirm({
      title: u.isActive ? `Deactivate ${u.fullName}?` : `Reactivate ${u.fullName}?`,
      body: u.isActive ? 'Deactivated staff cannot sign in or use MCP API keys.' : 'Staff member will regain access.',
      confirmLabel: u.isActive ? 'Deactivate' : 'Reactivate',
      danger: u.isActive,
    });
    if (!ok) return;
    const r = await api(`/staff/${u.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !u.isActive }) });
    if (r.success) {
      toast(u.isActive ? 'Staff deactivated' : 'Staff reactivated', 'success');
      refetch();
    } else {
      toast(r.error?.message ?? 'Action failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Staff Directory</h1>
        <p className="text-sm text-slate-500">{meta.total ?? rows.length} clinicians & hospital personnel</p>
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        <input className="input max-w-sm" placeholder="Search staff by name..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select className="input max-w-[200px]" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          {ROLES.map((r) => <option key={r || 'all'} value={r}>{r ? r.replaceAll('_', ' ') : 'All roles'}</option>)}
        </select>
      </div>
      <Card className="overflow-x-auto p-0">
        {loading ? <div className="p-5 space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div> : rows.length ? (
          <table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-5 py-3 font-medium">Name</th><th className="px-3 py-3 font-medium">Role</th><th className="px-3 py-3 font-medium">Department</th><th className="px-3 py-3 font-medium">Contact</th><th className="px-3 py-3 font-medium">Status</th><th className="px-3 py-3 text-right font-medium">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium">{u.fullName}</td>
                  <td className="px-3 py-3 text-xs font-semibold text-slate-600 dark:text-slate-300">{u.role.replaceAll('_', ' ')}</td>
                  <td className="px-3 py-3 text-slate-500">{u.department ?? '-'}</td>
                  <td className="px-3 py-3 text-xs text-slate-500">{u.authIdentity?.email ?? '-'}</td>
                  <td className="px-3 py-3"><StatusBadge status={u.isActive ? 'APPROVED' : 'REJECTED'} /></td>
                  <td className="px-3 py-3 text-right space-x-2">
                    <button className="text-brand-600 font-medium hover:underline" onClick={() => editDepartment(u)}>Edit dept</button>
                    <button className={u.isActive ? 'text-rose-600 font-medium hover:underline' : 'text-emerald-600 font-medium hover:underline'} onClick={() => toggleActive(u)}>{u.isActive ? 'Deactivate' : 'Activate'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState title="No staff members match" hint="Adjust search or role filter." />}
      </Card>
      <div className="flex items-center justify-between">
        <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
        <span className="text-sm text-slate-400">Page {page} / {totalPages}</span>
        <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
