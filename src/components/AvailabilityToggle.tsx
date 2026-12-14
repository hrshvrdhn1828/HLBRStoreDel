'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeMessage } from '@/lib/userError';

/** The executive's own switch for new orders. It goes off each night, and when the store manager closes the Live Terminal. */
export default function AvailabilityToggle({ on, holding }: { on: boolean; holding: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/availability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: !on }) });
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
    <div className={`flex flex-col gap-3 rounded-xl border-2 p-4 ${on ? 'border-grass-500 bg-grass-50' : 'border-amber-300 bg-amber-50'}`}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-base font-bold text-stone-800">{on ? 'You are available' : 'You are off duty'}</p>
          <p className="text-sm text-stone-600">{on ? 'New orders can be given to you.' : 'No new orders will come until you switch this on.'}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Available for orders"
          onClick={() => void change()}
          disabled={busy}
          className={`relative h-9 w-16 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-grass-500' : 'bg-stone-400'}`}
        >
          <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-[left] ${on ? 'left-8' : 'left-1'}`} />
        </button>
      </div>
      {holding > 0 && !on && <p className="text-sm font-semibold text-amber-800">You still have {holding} order(s) to deliver.</p>}
      <p className="text-xs text-stone-500">Switch it on when you start each day. It also goes off when the store manager closes the Live Terminal.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
