import { Fragment } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import OrderCard from '@/components/OrderCard';
import { getCurrentRider } from '@/lib/auth/rider';
import { listOrdersByStatus } from '@/lib/db/orders';
import { executiveNames, listColleagues } from '@/lib/db/team';
import { doorOn } from '@/lib/doorOn';
import { dayEnd, dayStart, indiaDay, MAX_RANGE_DAYS, readRange } from '@/lib/orderDays';
import { photosEnabled } from '@/lib/s3';
import { isVisibleToExecutive } from '@/lib/visibility';

export const dynamic = 'force-dynamic';

/** This executive's deliveries of the dates they choose (by when the order was placed). Nothing is read until both are given. */
export default async function PreviousDeliveriesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) redirect('/login');
  const { from, to } = await searchParams;
  const range = from || to ? readRange(from, to) : null;
  const today = indiaDay(new Date());

  let results: React.ReactNode = null;
  if (range && 'from' in range) {
    const orders = (await listOrdersByStatus(rider.storeId, ['delivered'], dayStart(range.from), dayEnd(range.to))).filter((o) =>
      isVisibleToExecutive(o, rider.employeeId)
    );
    const colleagues = await listColleagues(rider.storeId, rider.employeeId).catch(() => []);
    const known = Object.fromEntries(colleagues.map((c) => [c.employeeId, c.name]));
    const carried = orders.flatMap((o) => (o.passes ?? []).flatMap((p) => [p.from, p.to]));
    const names = { ...known, ...(await executiveNames(carried.filter((id) => id !== rider.employeeId && !known[id]))) };
    results =
      orders.length === 0 ? (
        <p className="py-10 text-center text-stone-400">No deliveries in these dates.</p>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-sm font-semibold text-stone-600">{orders.length} {orders.length === 1 ? 'delivery' : 'deliveries'}</p>
          {orders.map((order, i) => (
            <Fragment key={order.orderId}>
              {i > 0 && <hr aria-hidden className="border-t-4 border-dashed border-stone-400" />}
              <OrderCard order={order} position={i} photos={photosEnabled()} door={doorOn()} me={rider.employeeId} colleagues={colleagues} names={names} />
            </Fragment>
          ))}
        </div>
      );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-stone-800">Previous deliveries</h1>
        <Link href="/?tab=delivered" className="text-sm font-semibold text-blue-700 underline">Back to today</Link>
      </div>
      <form action="/previous" className="flex flex-wrap items-end gap-3 rounded-xl border border-stone-200 bg-white p-4">
        {(['from', 'to'] as const).map((name) => (
          <label key={name} className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            {name === 'from' ? 'From' : 'To'}
            <input type="date" name={name} required max={today} defaultValue={name === 'from' ? from : to} className="rounded-md border border-stone-300 px-3 py-2 font-normal" />
          </label>
        ))}
        <button type="submit" className="rounded-md bg-grass-600 px-4 py-2 text-sm font-semibold text-white hover:bg-grass-700">
          Show deliveries
        </button>
        <p className="w-full text-xs text-stone-500">Up to {MAX_RANGE_DAYS} days at a time.</p>
      </form>
      {range && 'error' in range && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{range.error}</p>}
      {results}
    </div>
  );
}
