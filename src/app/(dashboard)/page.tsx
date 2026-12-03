import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentRider } from '@/lib/auth/rider';
import { ASSIGNED_STATUSES, isVisibleToExecutive } from '@/lib/visibility';
import { listOrdersByStatus } from '@/lib/db/orders';
import OrderCard from '@/components/OrderCard';
import { getMyFloors } from '@/lib/db/floors';
import { photosEnabled } from '@/lib/s3';
import type { OrderStatus } from '@/types';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'active', label: 'Running orders', statuses: ['dispatched', ...ASSIGNED_STATUSES], empty: 'No running or assigned orders.' },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'], empty: 'No delivered orders yet.' },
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
    .filter((o) => isVisibleToExecutive(o, rider.employeeId))
    // Running orders first, then the assigned ones; each keeps the list's newest-first order.
    .sort((a, b) => Number(b.status === 'dispatched') - Number(a.status === 'dispatched'));

  const floors = await getMyFloors(rider.storeId, rider.employeeId);

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-lg border border-grass-200 bg-grass-50 px-3 py-2 text-sm text-stone-700">
        <b>Your floors today:</b> {floors.length ? floors.join(', ') : 'not allotted yet'}
      </p>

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

      {orders.length === 0 ? (
        <p className="py-16 text-center text-stone-400">{tab.empty}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {orders.map((order) => (
            <OrderCard key={order.orderId} order={order} photos={photosEnabled()} />
          ))}
        </div>
      )}
    </div>
  );
}
