'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** The rider's own lunch switch, with today's lunch as set by the manager. */
export default function LunchButton({ started, note, planned, holding }: { started: boolean; note: string | null; planned: string | null; holding: boolean }) {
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
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm ${note ? 'border-amber-300 bg-amber-50' : 'border-stone-200 bg-white'}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-stone-800">{note ? `You are ${note}` : 'Available for orders'}</p>
          <p className="text-xs text-stone-500">
            {planned ? `Lunch set by your manager: ${planned}` : 'To fix a lunch time in advance, ask your store manager.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void change(started ? 'end' : 'start')}
          disabled={busy || (!started && holding)}
          className={`shrink-0 rounded-md px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300 ${started ? 'bg-grass-500' : 'bg-amber-600'}`}
        >
          {started ? 'End lunch' : 'Start lunch'}
        </button>
      </div>
      {!started && holding && <p className="text-xs text-stone-500">You can’t start lunch while you have an order.</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
