import { notFound, redirect } from 'next/navigation';
import AvailabilityToggle from '@/components/AvailabilityToggle';
import { getCurrentRider } from '@/lib/auth/rider';
import { getExecutiveRow } from '@/lib/db/availability';
import { listOrdersByStatus } from '@/lib/db/orders';
import { dutyCheckOn } from '@/lib/dutyCheckOn';

export const dynamic = 'force-dynamic';

export default async function AvailabilityPage() {
  const rider = await getCurrentRider();
  if (!rider) redirect('/login');
  if (!dutyCheckOn()) notFound();

  const [mine, orders] = await Promise.all([getExecutiveRow(rider.employeeId), listOrdersByStatus(rider.storeId, ['preparing_order', 'packed', 'dispatched'])]);
  const holding = orders.filter((o) => o.assignedTo === rider.employeeId).length;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-bold text-stone-800">Availability</h1>
      <AvailabilityToggle on={!mine?.offDuty} holding={holding} />
    </div>
  );
}
