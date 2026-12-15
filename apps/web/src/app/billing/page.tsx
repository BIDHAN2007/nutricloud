'use client';
import { useState } from 'react';
import useQueryLike from '@/hooks/use-query';
import { api } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  subtotal: string | number;
  taxRate: string | number;
  taxAmount: string | number;
  total: string | number;
  createdAt: string;
  paidAt: string | null;
  patient?: { fullName: string; mrn: string };
}

interface PatientOpt { id: string; fullName: string; mrn: string; }

export default function BillingPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [description, setDescription] = useState('Clinical nutrition consultation & meal plan');
  const [amount, setAmount] = useState('1200');
  const [taxRate, setTaxRate] = useState('5');
  const [submitting, setSubmitting] = useState(false);

  const q = search ? `&search=${encodeURIComponent(search)}` : '';
  const { data, loading, meta: hookMeta, refetch } = useQueryLike(`/billing?page=${page}&pageSize=15${q}`);
  const { data: patientsData } = useQueryLike('/patients?page=1&pageSize=50');
  const { toast, confirm } = useUi();

  const rows = (Array.isArray(data) ? data : []) as InvoiceRow[];
  const patients = (Array.isArray(patientsData) ? patientsData : []) as PatientOpt[];
  const meta = (hookMeta as { total?: number; totalPages?: number } | null) ?? { total: rows.length, totalPages: 1 };
  const totalPages = Math.max(1, meta.totalPages ?? 1);

  const createInvoice = async () => {
    if (!patientId || !description.trim() || submitting) return;
    setSubmitting(true);
    const r = await api('/billing', {
      method: 'POST',
      body: JSON.stringify({
        patientId,
        items: [{ description: description.trim(), amount: Number(amount) || 0 }],
        taxRate: Number(taxRate) || 0,
        discount: 0,
      }),
    });
    setSubmitting(false);
    if (r.success) {
      toast('Invoice created', 'success');
      setShowCreate(false);
      refetch();
    } else {
      toast(r.error?.message ?? 'Failed to create invoice', 'error');
    }
  };

  const markPaid = async (inv: InvoiceRow) => {
    const ok = await confirm({
      title: `Mark ${inv.invoiceNumber} as paid?`,
      body: `Total amount: INR ${Number(inv.total).toLocaleString('en-IN')}`,
      confirmLabel: 'Mark Paid',
    });
    if (!ok) return;
    const r = await api(`/billing/${inv.id}/pay`, { method: 'POST' });
    if (r.success) {
      toast(`${inv.invoiceNumber} marked paid`, 'success');
      refetch();
    } else {
      toast(r.error?.message ?? 'Failed', 'error');
    }
  };

  const voidInvoice = async (inv: InvoiceRow) => {
    const ok = await confirm({
      title: `Void ${inv.invoiceNumber}?`,
      body: 'Voided invoices remain in the audit log and cannot be paid.',
      confirmLabel: 'Void Invoice',
      danger: true,
    });
    if (!ok) return;
    const r = await api(`/billing/${inv.id}/void`, { method: 'POST' });
    if (r.success) {
      toast(`${inv.invoiceNumber} voided`, 'success');
      refetch();
    } else {
      toast(r.error?.message ?? 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Billing & Invoices</h1>
          <p className="text-sm text-slate-500">{meta.total ?? rows.length} hospital invoices</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? 'Close form' : '+ Create invoice'}
        </button>
      </div>

      {showCreate ? (
        <Card className="space-y-3">
          <h2 className="font-semibold">New Invoice</h2>
          <div className="grid md:grid-cols-4 gap-3">
            <select className="input" value={patientId} onChange={(e) => setPatientId(e.target.value)} aria-label="Patient">
              <option value="">Select patient...</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.fullName} ({p.mrn})</option>)}
            </select>
            <input className="input md:col-span-2" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Line item description" />
            <div className="flex gap-2">
              <input type="number" min="0" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
              <input type="number" min="0" max="28" className="input w-20" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="Tax %" />
            </div>
          </div>
          <div className="flex justify-end">
            <button className="btn-primary text-sm" disabled={!patientId || !description.trim() || submitting} onClick={createInvoice}>
              {submitting ? 'Creating...' : 'Save invoice'}
            </button>
          </div>
        </Card>
      ) : null}

      <input className="input max-w-md" placeholder="Search by invoice number..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />

      <Card className="overflow-x-auto p-0">
        {loading ? <div className="p-5 space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div> : rows.length ? (
          <table className="w-full text-sm min-w-[740px]">
            <thead><tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-5 py-3 font-medium">Invoice #</th><th className="px-3 py-3 font-medium">Patient</th><th className="px-3 py-3 font-medium">Subtotal</th><th className="px-3 py-3 font-medium">Total</th><th className="px-3 py-3 font-medium">Status</th><th className="px-3 py-3 text-right font-medium">Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-5 py-3 font-medium">{inv.invoiceNumber}</td>
                  <td className="px-3 py-3">{inv.patient?.fullName ?? '-'}</td>
                  <td className="px-3 py-3">₹{Number(inv.subtotal).toLocaleString('en-IN')}</td>
                  <td className="px-3 py-3 font-semibold">₹{Number(inv.total).toLocaleString('en-IN')}</td>
                  <td className="px-3 py-3"><StatusBadge status={inv.status} /></td>
                  <td className="px-3 py-3 text-right space-x-2">
                    {inv.status === 'DUE' ? (
                      <>
                        <button className="text-emerald-600 font-medium hover:underline" onClick={() => markPaid(inv)}>Mark paid</button>
                        <button className="text-rose-600 font-medium hover:underline" onClick={() => voidInvoice(inv)}>Void</button>
                      </>
                    ) : <span className="text-xs text-slate-400">{inv.paidAt ? 'Paid' : '-'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState title="No invoices yet" hint="Create an invoice for any registered patient." />}
      </Card>
      <div className="flex items-center justify-between">
        <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
        <span className="text-sm text-slate-400">Page {page} / {totalPages}</span>
        <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
