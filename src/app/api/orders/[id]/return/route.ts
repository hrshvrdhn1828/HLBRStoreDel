import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { getOrder, saveReturn } from '@/lib/db/orders';
import { listColleagues } from '@/lib/db/team';
import { pendingReturn, takeOver } from '@/lib/returns';

/** The next executive down accepts goods that are going back to the store. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  try {
    const order = await getOrder((await params).id);
    const current = order && order.storeId === rider.storeId ? pendingReturn(order) : undefined;
    if (!order || !current) return NextResponse.json({ error: 'There is nothing to take over on this order' }, { status: 409 });
    const team = await listColleagues(rider.storeId, '');
    const next = takeOver(current, rider.employeeId, new Date().toISOString(), (id) => team.some((c) => c.employeeId === id && !c.lunch));
    if (!next || !(await saveReturn(order.orderId, current.rev, next))) {
      return NextResponse.json({ error: 'This return has changed. Refresh and check it.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Taking over a return failed', err);
    return NextResponse.json({ error: 'Could not save. Try again.' }, { status: 500 });
  }
}
