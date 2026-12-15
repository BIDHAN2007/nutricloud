'use client';
import { useState } from 'react';
import useQueryLike from '@/hooks/use-query';
import { api } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';

interface WebhookRow {
  id: string;
  url: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
  _count?: { deliveries: number };
}

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const WEBHOOK_EVENTS = [
  'patient.created', 'patient.updated',
  'admission.created', 'admission.updated', 'admission.discharged',
  'dietplan.submitted', 'dietplan.approved', 'dietplan.rejected',
] as const;

export default function IntegrationsPage() {
  const { data: hooksData, loading: loadingHooks, refetch: refetchHooks } = useQueryLike('/webhooks');
  const { data: keysData, loading: loadingKeys, refetch: refetchKeys } = useQueryLike('/api-keys');
  const { toast, confirm } = useUi();

  const [hookUrl, setHookUrl] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(['patient.created', 'dietplan.approved']);
  const [newWebhookSecret, setNewWebhookSecret] = useState<string | null>(null);
  const [savingHook, setSavingHook] = useState(false);

  const [keyName, setKeyName] = useState('');
  const [expiresDays, setExpiresDays] = useState('90');
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);

  const webhooks = (Array.isArray(hooksData) ? hooksData : []) as WebhookRow[];
  const apiKeys = (Array.isArray(keysData) ? keysData : []) as ApiKeyRow[];

  const toggleEvent = (ev: string) => {
    setSelectedEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));
  };

  const createWebhook = async () => {
    if (!hookUrl.trim() || !selectedEvents.length || savingHook) return;
    setSavingHook(true);
    const r = await api<{ secret?: string }>('/webhooks', {
      method: 'POST',
      body: JSON.stringify({ url: hookUrl.trim(), events: selectedEvents }),
    });
    setSavingHook(false);
    if (r.success && r.data) {
      setNewWebhookSecret(r.data.secret ?? null);
      setHookUrl('');
      toast('Webhook endpoint registered', 'success');
      refetchHooks();
    } else {
      toast(r.error?.message ?? 'Webhook creation failed', 'error');
    }
  };

  const testWebhook = async (id: string) => {
    const r = await api<{ ok: boolean; reason?: string; note?: string }>(`/webhooks/${id}/test`, { method: 'POST' });
    if (r.success && r.data?.ok) {
      toast(r.data.note ?? 'Test webhook dispatched', 'success');
      refetchHooks();
    } else {
      toast(r.data?.reason ?? r.error?.message ?? 'Test failed', 'error');
    }
  };

  const createApiKey = async () => {
    if (!keyName.trim() || savingKey) return;
    setSavingKey(true);
    const r = await api<{ apiKey?: string }>('/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name: keyName.trim(), expiresInDays: Number(expiresDays) || 90 }),
    });
    setSavingKey(false);
    if (r.success && r.data) {
      setNewApiKey(r.data.apiKey ?? null);
      setKeyName('');
      toast('API key created', 'success');
      refetchKeys();
    } else {
      toast(r.error?.message ?? 'Failed to create key', 'error');
    }
  };

  const revokeKey = async (k: ApiKeyRow) => {
    const ok = await confirm({
      title: `Revoke API key "${k.name}"?`,
      body: 'Any MCP client using this key will immediately receive 401 Unauthorized.',
      confirmLabel: 'Revoke key',
      danger: true,
    });
    if (!ok) return;
    const r = await api(`/api-keys/${k.id}/revoke`, { method: 'POST' });
    if (r.success) {
      toast('API key revoked', 'success');
      refetchKeys();
    } else {
      toast(r.error?.message ?? 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Integrations & API Access</h1>
        <p className="text-sm text-slate-500">SSRF-hardened outbound webhooks (HMAC-SHA256) and scoped MCP API keys.</p>
      </div>

      {/* Webhooks */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Outbound Webhooks</h2>
        {newWebhookSecret ? (
          <Card className="border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 space-y-2">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">Webhook signing secret (shown once):</p>
            <code className="block rounded-lg bg-slate-900 text-emerald-300 px-3 py-2 text-xs break-all">{newWebhookSecret}</code>
            <button className="btn-ghost text-xs" onClick={() => setNewWebhookSecret(null)}>Dismiss</button>
          </Card>
        ) : null}

        <Card className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <input
              className="input flex-1 min-w-[260px]"
              placeholder="https://hooks.yourhospital.in/nutricloud"
              value={hookUrl}
              onChange={(e) => setHookUrl(e.target.value)}
            />
            <button className="btn-primary" disabled={!hookUrl.trim() || !selectedEvents.length || savingHook} onClick={createWebhook}>
              {savingHook ? 'Adding…' : '+ Add webhook'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {WEBHOOK_EVENTS.map((ev) => {
              const on = selectedEvents.includes(ev);
              return (
                <button
                  key={ev}
                  type="button"
                  onClick={() => toggleEvent(ev)}
                  className={`chip text-xs ${on ? 'chip-on' : 'chip-off'}`}
                >
                  {ev}
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="overflow-x-auto p-0">
          {loadingHooks ? (
            <div className="p-5"><Skeleton className="h-20" /></div>
          ) : webhooks.length ? (
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="px-5 py-3 font-medium">Endpoint URL</th>
                  <th className="px-3 py-3 font-medium">Events</th>
                  <th className="px-3 py-3 font-medium">Deliveries</th>
                  <th className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {webhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="px-5 py-3 font-mono text-xs break-all">{w.url}</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{w.events.join(', ')}</td>
                    <td className="px-3 py-3 text-xs">{w._count?.deliveries ?? 0}</td>
                    <td className="px-3 py-3 text-right">
                      <button className="text-brand-600 font-medium hover:underline text-xs" onClick={() => testWebhook(w.id)}>Send test</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <EmptyState title="No webhook endpoints configured" hint="Only public HTTPS URLs are accepted (SSRF protected)." />}
        </Card>
      </section>

      {/* MCP API Keys */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">MCP API Keys</h2>
        {newApiKey ? (
          <Card className="border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">New MCP API key (copy now — shown once):</p>
            <code className="block rounded-lg bg-slate-900 text-emerald-300 px-3 py-2 text-xs break-all">{newApiKey}</code>
            <button className="btn-ghost text-xs" onClick={() => setNewApiKey(null)}>Dismiss</button>
          </Card>
        ) : null}

        <Card className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[220px]">
            <label className="label" htmlFor="key-name">Key label</label>
            <input id="key-name" className="input" placeholder="e.g. Ward Nurse Agent" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
          </div>
          <div className="w-36">
            <label className="label" htmlFor="key-exp">Expires (days)</label>
            <input id="key-exp" type="number" min="1" max="365" className="input" value={expiresDays} onChange={(e) => setExpiresDays(e.target.value)} />
          </div>
          <button className="btn-primary" disabled={!keyName.trim() || savingKey} onClick={createApiKey}>
            {savingKey ? 'Generating…' : '+ Issue API key'}
          </button>
        </Card>

        <Card className="overflow-x-auto p-0">
          {loadingKeys ? (
            <div className="p-5"><Skeleton className="h-20" /></div>
          ) : apiKeys.length ? (
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Prefix</th>
                  <th className="px-3 py-3 font-medium">Expires</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {apiKeys.map((k) => (
                  <tr key={k.id}>
                    <td className="px-5 py-3 font-medium">{k.name}</td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-500">{k.keyPrefix}…</td>
                    <td className="px-3 py-3 text-xs text-slate-500">{k.expiresAt ? new Date(k.expiresAt).toLocaleDateString('en-IN') : 'Never'}</td>
                    <td className="px-3 py-3"><StatusBadge status={k.revokedAt ? 'REJECTED' : 'APPROVED'} /></td>
                    <td className="px-3 py-3 text-right">
                      {!k.revokedAt ? (
                        <button className="text-rose-600 font-medium hover:underline text-xs" onClick={() => revokeKey(k)}>Revoke</button>
                      ) : <span className="text-xs text-slate-400">Revoked</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <EmptyState title="No MCP API keys" hint="Issue a scoped key to connect external MCP clients." />}
        </Card>
      </section>
    </div>
  );
}
