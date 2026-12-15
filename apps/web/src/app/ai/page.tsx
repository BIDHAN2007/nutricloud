'use client';
import { useEffect, useRef, useState } from 'react';
import { api, getAccessToken, API_URL } from '@/lib/api';
import { Card, Skeleton } from '@/components/ui';

interface Msg { role: 'user' | 'assistant' | 'tool'; text: string }

export default function AiPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async () => {
    const text = input.trim(); if (!text || streaming) return;
    setInput(''); setStreaming(true); setNotice(null);
    setMessages((m) => [...m, { role: 'user', text }]);
    try {
      const res = await fetch(`${API_URL}/ai/ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${getAccessToken()}` },
        body: JSON.stringify({ message: text, conversationId }),
      });
      if (!res.body) throw new Error('No stream');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = ''; let assistantText = '';
      let cid: string | undefined;
      const handleEvent = (event: string, data: string) => {
        if (event === 'token') { const d = JSON.parse(data) as { text: string }; assistantText += d.text; setMessages((m) => { const last = m[m.length - 1]; if (last?.role === 'assistant') { return [...m.slice(0, -1), { role: 'assistant', text: assistantText }]; } return [...m, { role: 'assistant', text: assistantText }]; }); }
        if (event === 'tool') { const d = JSON.parse(data) as { name: string; result: { ok: boolean; error?: { code: string; message: string } } }; setMessages((m) => [...m, { role: 'tool', text: d.result.ok ? `✓ ${d.name} executed` : `✗ ${d.name}: ${d.result.error?.message ?? 'failed'}` }]); if (d.result.error?.code === 'CONFIRMATION_REQUIRED') setNotice(`The action "${d.name}" needs your explicit confirmation. Reply with "confirm" to proceed.`); }
        if (event === 'done') { const d = JSON.parse(data) as { conversationId: string }; cid = d.conversationId; setConversationId(d.conversationId); }
        if (event === 'error') { const d = JSON.parse(data) as { message: string }; setMessages((m) => [...m, { role: 'assistant', text: `⚠️ ${d.message}` }]); }
      };
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (;;) {
          const idx = buffer.indexOf('\n\n'); if (idx === -1) break;
          const chunk = buffer.slice(0, idx); buffer = buffer.slice(idx + 2);
          const evLine = chunk.split('\n').find((l) => l.startsWith('event: '));
          const dLine = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (evLine && dLine) handleEvent(evLine.slice(7).trim(), dLine.slice(6).trim());
        }
      }
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: 'Connection error. Please retry.' }]);
    } finally { setStreaming(false); }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div><h1 className="text-2xl font-bold">AI Assistant</h1><p className="text-sm text-slate-500">Role-scoped tools · drafts only · human approval for clinical actions.</p></div>
      {notice ? <p className="text-sm rounded-xl px-4 py-2 bg-amber-50 dark:bg-amber-950/40 text-amber-700">{notice}</p> : null}
      <Card className="min-h-80 space-y-3">
        {messages.length === 0 ? <p className="text-sm text-slate-400">Ask e.g. “Summarize today's operations” or “Compute requirements for a 70kg, 175cm, 60y male, diabetic, sedentary”.</p> : null}
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <p className={m.role === 'user' ? 'max-w-[80%] rounded-2xl bg-brand-600 text-white px-4 py-2 text-sm' : m.role === 'tool' ? 'text-xs text-slate-400 border-l-2 border-brand-300 pl-3' : 'max-w-[80%] rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm whitespace-pre-wrap'}>{m.text}</p>
          </div>
        ))}
        {streaming ? <Skeleton className="h-6 w-40" /> : null}
        <div ref={endRef} />
      </Card>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask the assistant…" aria-label="Message" disabled={streaming} />
        <button className="btn-primary" disabled={streaming || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
