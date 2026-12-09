'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Colleague } from '@/lib/db/team';
import ArrivalPhoto from '@/components/ArrivalPhoto';
import type { RiderOrder } from '@/types';
import { safeMessage } from '@/lib/userError';

function usePass(orderId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(action: 'request' | 'accept' | 'decline' | 'cancel', to?: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/pass`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, to }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      router.refresh();
    } catch (err) {
      setError(safeMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return { send, busy, error };
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });

const solid = 'rounded-md bg-grass-500 px-3 py-2 text-sm font-semibold text-white disabled:bg-stone-300';
const plain = 'rounded-md bg-white border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50';

/** Shown to the executive being asked to take an order. */
export function IncomingPass({ orderId, fromName, atFloor, reachedAt }: { orderId: string; fromName: string; atFloor?: string; reachedAt?: string }) {
  const { send, busy, error } = usePass(orderId);
  return (
    <div className="flex flex-col gap-2 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
      <p className="text-sm font-bold text-stone-800">
        {reachedAt
          ? `${fromName} reached ${atFloor ? `the ${atFloor}` : 'the handover floor'} at ${time(reachedAt)} and is waiting. Your time has started.`
          : atFloor
            ? `${fromName} will hand you this order on the ${atFloor}. Accept it once you have it.`
            : `${fromName} wants to pass this order to you. Accept it once you have it.`}
      </p>
      {reachedAt && (
        <a href={`/api/orders/${orderId}/handover-photo`} target="_blank" rel="noopener noreferrer" className="w-fit text-xs font-semibold underline">Floor photo</a>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => void send('accept')} disabled={busy} className={`flex-1 ${solid}`}>Accept</button>
        {!reachedAt && <button type="button" onClick={() => void send('decline')} disabled={busy} className={`flex-1 ${plain}`}>Decline</button>}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Shown to the executive holding an order that is out: pass it on, or see and cancel the pass being waited for. */
export function PassOrder({ order, colleagues, photos }: { order: RiderOrder; colleagues: Colleague[]; photos: boolean }) {
  const { send, busy, error } = usePass(order.orderId);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const covering = colleagues.find((c) => !c.lunch && c.floors.includes(order.floor));
  const [chosen, setChosen] = useState('');
  const to = chosen || covering?.employeeId || '';

  const asked = order.passRequest;
  if (asked) {
    const { handover } = asked;
    return (
      <div className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3">
        <p className="text-sm font-bold text-amber-800">
          {handover
            ? `You reached the floor at ${time(handover.at)}. Waiting for ${asked.toName} to accept: your time has stopped.`
            : `Hand over to ${asked.toName}${asked.atFloor ? ` on the ${asked.atFloor}` : ''}. Waiting for them to accept.`}
        </p>
        {handover ? (
          <a href={`/api/orders/${order.orderId}/handover-photo`} target="_blank" rel="noopener noreferrer" className="w-fit text-xs font-semibold underline">Floor photo</a>
        ) : (
          photos && (
            <ArrivalPhoto
              orderId={order.orderId}
              step="handover"
              label={asked.atFloor ? `Reached ${asked.atFloor}: take photo` : 'Reached the floor: take photo'}
              hint="Show the floor number on the wall. Your time stops here."
            />
          )
        )}
        {confirming ? (
          <div className="flex flex-col gap-2 rounded-md border border-red-200 bg-white p-3">
            <p className="text-sm font-semibold text-stone-800">
              Cancel the pass to {asked.toName}?
              {handover ? ' You are already on their floor, so the order stays with you and your time starts again.' : ' The order stays with you.'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void send('cancel')} disabled={busy} className="flex-1 rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Cancelling…' : 'Yes, cancel pass'}
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={`flex-1 ${plain}`}>No, keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={`w-fit ${plain}`}>Cancel pass</button>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    );
  }
  if (!colleagues.length) return null;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={plain}>Pass order</button>;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-stone-200 p-3">
      <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
        Pass to
        <select value={to} onChange={(e) => setChosen(e.target.value)} className="rounded-md border border-stone-200 px-2 py-2 text-sm">
          <option value="" disabled>Choose…</option>
          {colleagues.map((c) => (
            <option key={c.employeeId} value={c.employeeId} disabled={Boolean(c.lunch)}>
              {c.name}{c.floors.includes(order.floor) ? ' · covers this floor' : ''}{c.lunch ? ` · ${c.lunch}` : ''}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={() => void send('request', to)} disabled={busy || !to} className={`flex-1 ${solid}`}>Send pass</button>
        <button type="button" onClick={() => setOpen(false)} className={`flex-1 ${plain}`}>Close</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
