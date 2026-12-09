'use client';

import { useState } from 'react';
import { safeMessage } from '@/lib/userError';

/** How long the button rests after a call is placed (the server also refuses calls closer together than this). */
const REST_MS = 30_000;

// The same file in the storefront and the Delivery app: keep the copies alike.
export default function CallButton({ orderId, label }: { orderId: string; label: string }) {
  const [state, setState] = useState<'idle' | 'calling' | 'placed'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function call() {
    setState('calling');
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/call`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not place the call');
      setState('placed');
      setTimeout(() => setState('idle'), REST_MS);
    } catch (err) {
      setError(safeMessage(err));
      setState('idle');
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={call}
        disabled={state !== 'idle'}
        className="flex items-center justify-center gap-2 rounded-lg border-2 border-grass-500 px-4 py-2 text-sm font-semibold text-grass-500 hover:bg-grass-50 disabled:opacity-60"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2z" />
        </svg>
        {state === 'calling' ? 'Calling…' : label}
      </button>
      {state === 'placed' && <p className="text-center text-xs text-stone-600">Your phone will ring now. Answer it to be connected.</p>}
      {error && <p className="text-center text-xs text-red-600">{error}</p>}
    </div>
  );
}
