import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { listOrdersByStatus } from '@/lib/db/orders';
import { atLunchTime, startedLunch } from '@/lib/availability';
import { endLunch, getExecutiveRow, startLunch } from '@/lib/db/availability';

const refuse = (error: string, status = 409) => NextResponse.json({ error }, { status });

/**
 * A delivery executive starts or ends their lunch. It can start only in the time the store manager set for today, and not
 * while they hold, or are being passed, an order.
 */
export async function POST(request: NextRequest) {
  const rider = await getCurrentRider();
  if (!rider) return refuse('Not authenticated', 401);
  const body = await request.json().catch(() => null);

  try {
    if (body?.action === 'end') {
      if (!startedLunch(await getExecutiveRow(rider.employeeId))) return refuse('You are not on a lunch you started.');
      await endLunch(rider.employeeId);
      return NextResponse.json({ ok: true });
    }
    if (body?.action !== 'start') return refuse('Invalid request', 400);

    // Read before looking at the orders: an order given in between makes startLunch refuse.
    const mine = await getExecutiveRow(rider.employeeId);
    if (!atLunchTime(mine)) return refuse('You can start lunch only in the time set by your store manager.');
    if (startedLunch(mine)) return refuse('Your lunch has already started.');
    const orders = await listOrdersByStatus(rider.storeId, ['preparing_order', 'packed', 'dispatched']);
    if (orders.some((o) => o.assignedTo === rider.employeeId)) return refuse('You have an order assigned. Finish or pass it before starting lunch.');
    if (orders.some((o) => o.passRequest?.to === rider.employeeId)) return refuse('Accept or decline the order being passed to you first.');
    if (!(await startLunch(rider.employeeId, mine?.assignSeq))) return refuse('An order was just assigned to you.');
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Changing a lunch break failed', err);
    return refuse('Could not change your lunch break', 500);
  }
}
