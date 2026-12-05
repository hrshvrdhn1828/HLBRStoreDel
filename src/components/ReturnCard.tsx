'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ArrivalPhoto from '@/components/ArrivalPhoto';
import type { RiderOrder } from '@/types';

export interface ReturnView {
  order: RiderOrder;
  /** Whether this executive has the goods; otherwise they are about to take them. */
  holding: boolean;
  holderName: string;
  /** Who takes them next; absent when they go straight to the store. */
  nextName?: string;
  floor?: string;
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });

/** Goods going back to the store: what to carry, where to hand it over, and accepting it from above. */
export default function ReturnCard({ view, photos }: { view: ReturnView; photos: boolean }) {
  const { order, holding, holderName, nextName, floor } = view;
  const back = order.parcelReturn!;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/orders/${order.orderId}/return`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save. Try again.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const where = floor ? ` on the ${floor}` : '';

  return (
    <article aria-label={`Return ${order.orderNumber}`} className="flex flex-col gap-2 rounded-2xl border-4 border-red-600 bg-red-50 p-3 shadow-md">
      <p className="text-xs font-bold uppercase tracking-wide text-red-700">Return to store · Order ID</p>
      <h2 className="break-all text-xl font-extrabold text-stone-900">{order.orderNumber}</h2>
      <p className="text-sm text-stone-700">{order.customerName} · Floor {order.floor} · {order.unitNo}</p>
      <div className="rounded-lg border border-red-200 bg-white p-3 text-sm font-semibold text-stone-900">
        {back.what === 'parcel' ? <p>The whole parcel</p> : order.issue?.items.map((i) => <p key={i.productId}>{i.name} × {i.qty}</p>)}
      </div>

      {holding ? (
        !nextName ? (
          <p className="text-base font-bold text-red-800">Take it to the store. The store manager marks it received.</p>
        ) : back.reached ? (
          <p className="rounded-lg bg-amber-100 p-3 text-sm font-bold text-amber-900">You reached the floor at {time(back.reached.at)}. Waiting for {nextName} to accept.</p>
        ) : (
          <>
            <p className="text-base font-bold text-red-800">Bring it down{where} and hand it to {nextName}.</p>
            {photos && <ArrivalPhoto orderId={order.orderId} step="return-photo" label={floor ? `Reached ${floor}: take photo` : 'Reached the floor: take photo'} hint="Show the floor number on the wall." />}
          </>
        )
      ) : (
        <>
          <p className="text-sm font-bold text-stone-900">
            {back.reached ? `${holderName} reached${floor ? ` the ${floor}` : ' the handover floor'} at ${time(back.reached.at)} and is waiting.` : `${holderName} is bringing this down to hand to you${where}.`}
          </p>
          {back.reached && <a href={`/api/orders/${order.orderId}/return-photo`} target="_blank" rel="noopener noreferrer" className="w-fit text-xs font-semibold underline">Floor photo</a>}
          <button type="button" disabled={busy} onClick={accept} className="rounded-lg bg-grass-500 px-4 py-3 font-bold text-white disabled:opacity-50">Accept: I have it</button>
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </article>
  );
}
