import { Fragment } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentRider } from '@/lib/auth/rider';
import { ASSIGNED_STATUSES, isVisibleToExecutive } from '@/lib/visibility';
import { listDeliveredSince, listOrdersByStatus, listReturns } from '@/lib/db/orders';
import ReturnCard, { type ReturnView } from '@/components/ReturnCard';
import { meetingFloor, receiverOf } from '@/lib/returns';
import IncentiveProgress from '@/components/IncentiveProgress';
import { incentiveAfterFor, todayRun, todaysOrdersSince } from '@/lib/incentive';
import OrderCard from '@/components/OrderCard';
import LunchButton from '@/components/LunchButton';
import { getAllotment } from '@/lib/db/floors';
import { executiveNames, listColleagues } from '@/lib/db/team';
import { getExecutiveRow } from '@/lib/db/availability';
import { isWorking, istTime, lunchNote, plannedToday, startedLunch } from '@/lib/availability';
import { photosEnabled } from '@/lib/s3';
import { doorOn } from '@/lib/doorOn';
import { deliveredToday } from '@/lib/orderDays';
import type { OrderStatus } from '@/types';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'active', label: 'Running orders', statuses: ['dispatched', ...ASSIGNED_STATUSES], empty: 'No running or assigned orders.' },
  { key: 'delivered', label: 'Delivered today', statuses: ['delivered'], empty: 'Nothing delivered yet today.' },
];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  // Layouts don't re-run on every navigation, so the page checks the session itself too.
  const rider = await getCurrentRider();
  if (!rider) redirect('/login');

  const { tab: tabParam } = await searchParams;
  const tab = TABS.find((t) => t.key === tabParam) ?? TABS[0];
  const orders = (await listOrdersByStatus(rider.storeId, tab.statuses as OrderStatus[]))
    .filter((o) => isVisibleToExecutive(o, rider.employeeId) && (tab.key !== 'delivered' || deliveredToday(o)))
    // Running orders first, then the assigned ones; each keeps the list's newest-first order.
    .sort((a, b) => Number(b.status === 'dispatched') - Number(a.status === 'dispatched'));

  const floors = (await getAllotment(rider.storeId))[rider.employeeId] ?? [];
  // The delivery list matters most: a problem with lunch breaks or passing only hides them.
  const hide = <T,>(fallback: T) => (err: unknown) => {
    console.error('Reading the team failed', err);
    return fallback;
  };
  const colleagues = await listColleagues(rider.storeId, rider.employeeId).catch(hide([]));
  // For the time breakdown of passed orders: everyone who carried one, whether or not they are in today's floor allotment.
  const known = Object.fromEntries(colleagues.map((c) => [c.employeeId, c.name]));
  const carried = orders.flatMap((o) => (o.passes ?? []).flatMap((p) => [p.from, p.to]));
  const names = { ...known, ...(await executiveNames(carried.filter((id) => id !== rider.employeeId && !known[id]))) };
  const mine = await getExecutiveRow(rider.employeeId).then((row) => ({ row })).catch(hide(null));
  const planned = plannedToday(mine?.row);
  // Hidden if it can't be worked out: it must never get in the way of the orders.
  const run = await listDeliveredSince(rider.storeId, todaysOrdersSince())
    .then((delivered) => todayRun(rider.storeId, rider.employeeId, delivered, incentiveAfterFor(rider)))
    .catch(hide(null));
  const holding = (await listOrdersByStatus(rider.storeId, ['dispatched', ...ASSIGNED_STATUSES])).some((o) => o.assignedTo === rider.employeeId);

  // Goods on their way back, shown to whoever has them and whoever takes them next, whatever the order is doing now.
  const returns: ReturnView[] = [];
  if (tab.key === 'active') {
    const back = await listReturns(rider.storeId).catch(hide([]));
    if (back.length) {
      const team = await listColleagues(rider.storeId, '').catch(hide([]));
      const free = (id: string) => team.some((c) => c.employeeId === id && !c.lunch);
      const found = await executiveNames(back.map((o) => o.parcelReturn!.holder)).catch(hide({} as Record<string, string>));
      for (const order of back) {
        const { holder } = order.parcelReturn!;
        const next = receiverOf(order.parcelReturn!, free);
        if (holder !== rider.employeeId && next !== rider.employeeId) continue;
        const taker = team.find((c) => c.employeeId === next);
        returns.push({ order, holding: holder === rider.employeeId, holderName: found[holder] ?? holder, nextName: next ? (taker?.name ?? next) : undefined, floor: meetingFloor(taker?.floors) });
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!isWorking(rider) && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          Your cover has ended. Finish what you are holding; no new orders will come.
        </p>
      )}
      <p className="rounded-lg border border-grass-200 bg-grass-50 px-3 py-2 text-sm text-stone-700">
        <b>Your floors today:</b> {floors.length ? floors.join(', ') : 'not allotted yet'}
      </p>

      {run && <IncentiveProgress run={run} after={incentiveAfterFor(rider)} />}

      {mine?.row?.offDuty && (
        <Link href="/availability" className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          You are off duty, so no new orders will come. Tap here to switch on Availability.
        </Link>
      )}

      {mine && !mine.row?.offDuty && (
        <LunchButton
          started={startedLunch(mine.row)}
          note={lunchNote(mine.row)}
          planned={planned ? { ...planned, over: istTime(new Date()) >= planned.to } : null}
          holding={holding}
        />
      )}

      <div className="flex gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'active' ? '/' : `/?tab=${t.key}`}
            className={`rounded-full border px-3 py-1 text-sm ${
              t.key === tab.key
                ? 'border-grass-500 bg-grass-500 font-semibold text-white'
                : 'border-stone-200 text-stone-500 hover:border-grass-300'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {returns.map((view) => <ReturnCard key={view.order.orderId} view={view} photos={photosEnabled()} />)}

      {tab.key === 'delivered' && (
        <Link href="/previous" className="self-start text-sm font-semibold text-blue-700 underline">
          Previous deliveries, by date
        </Link>
      )}

      {orders.length === 0 ? (
        <p className="py-16 text-center text-stone-400">{tab.empty}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {orders.map((order, i) => (
            <Fragment key={order.orderId}>
              {i > 0 && <hr aria-hidden className="border-t-4 border-dashed border-stone-400" />}
              <OrderCard order={order} position={i} photos={photosEnabled()} door={doorOn()} me={rider.employeeId} colleagues={colleagues} names={names} />
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
