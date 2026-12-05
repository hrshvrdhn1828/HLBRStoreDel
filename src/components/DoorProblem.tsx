'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ISSUE_LABELS } from '@/lib/door';
import type { RiderOrder } from '@/types';

/** The rider's side of a problem at the door: the button, waiting for the customer, and what they reported. */
export default function DoorProblem({ order, me }: { order: RiderOrder; me: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const issue = order.issue?.atDoor && order.issue.state === 'replace' ? order.issue : undefined;
  const paid = order.payments?.paymentStatus === 'paid';

  async function send(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/orders/${order.orderId}/door`, { method });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save. Try again.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (issue) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm text-red-900">
        <p className="font-bold">Customer reported: {ISSUE_LABELS[issue.type]}</p>
        {issue.items.map((i) => <p key={i.productId} className="font-semibold">{i.name} × {i.qty}</p>)}
        <p>
          {!paid
            ? 'Do not collect money. The whole parcel goes back.'
            : issue.type === 'missing'
              ? 'The customer keeps what they received. Nothing to take back.'
              : 'Take the item above. The customer keeps the rest.'}
        </p>
        {order.parcelReturn && (
          <p className="font-bold">{order.parcelReturn.received ? 'The store has received it back.' : order.parcelReturn.holder === me ? 'Follow “Return to store” at the top of your list.' : 'You have handed it on. It is on its way to the store.'}</p>
        )}
        <p className="text-xs">The store will send the replacement or cancel the order. No passcode is needed now.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {order.doorFlag ? (
        <div className="flex flex-col gap-2 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-bold">Ask the customer to open this order and tap “Issues with Parcel”.</p>
          <button type="button" disabled={busy} onClick={() => send('DELETE')} className="rounded-lg border border-stone-400 bg-white px-3 py-2 font-semibold text-stone-700 disabled:opacity-50">
            No issue: continue delivery
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => send('POST')} className="rounded-lg border-2 border-red-600 bg-white px-3 py-3 text-sm font-bold text-red-700 disabled:opacity-50">
          Customer Has Issues in Accepting
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
