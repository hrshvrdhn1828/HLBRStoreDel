'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeMessage } from '@/lib/userError';

/** The rider's lunch switch. It works only in the time the store manager set for today. */
export default function LunchButton({ started, note, planned, holding }: { started: boolean; note: string | null; planned: { from: string; to: string; over: boolean } | null; holding: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(action: 'start' | 'end') {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/lunch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      router.refresh();
    } catch (err) {
      setError(safeMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm ${note ? 'border-amber-300 bg-amber-50' : 'border-stone-200 bg-white'}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-stone-800">{started ? `You are ${note}` : note ? `Your lunch time, until ${planned?.to}` : 'Available for orders'}</p>
          <p className="text-xs text-stone-500">
            {!planned
              ? 'No lunch time set for today. Ask your store manager.'
              : planned.over
                ? `Your lunch time today (${planned.from} to ${planned.to}) is over.`
                : `Lunch time set by your manager: ${planned.from} to ${planned.to}. No new orders come in it.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void change(started ? 'end' : 'start')}
          disabled={busy || (!started && (!note || holding))}
          className={`shrink-0 rounded-md px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300 ${started ? 'bg-grass-500' : 'bg-amber-600'}`}
        >
          {started ? 'End lunch' : 'Start lunch'}
        </button>
      </div>
      {!started && note && holding && <p className="text-xs text-stone-500">Finish or pass your order to start lunch.</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
