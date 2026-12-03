import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { acceptPass, clearPassRequest, getOrder, requestPass } from '@/lib/db/orders';
import { listColleagues } from '@/lib/db/team';
import { getAllotment } from '@/lib/db/floors';
import { nextHandover } from '@/lib/relay';
import { getExecutiveRow } from '@/lib/db/availability';
import { lunchNote } from '@/lib/availability';

const refuse = (error: string, status = 409) => NextResponse.json({ error }, { status });
const CHANGED = 'This order was just changed. Refresh and try again.';

/** Passing an order that is out: the holder asks (or cancels), the other executive accepts or declines. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) return refuse('Not authenticated', 401);
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const action: unknown = body?.action;

  try {
    const order = await getOrder(id);
    if (!order || order.storeId !== rider.storeId) return refuse('Order not found', 404);
    if (order.status !== 'dispatched') return refuse('This order is not out for delivery');
    if (order.arrivedAt) return refuse('The arrival photo is already uploaded, so this order can’t be passed.');
    const pending = order.passRequest;

    if (action === 'request') {
      if (order.assignedTo !== rider.employeeId) return refuse('Only the executive holding this order can pass it', 403);
      const to = (await listColleagues(rider.storeId, rider.employeeId)).find((c) => c.employeeId === body?.to);
      if (!to) return refuse('Choose who to pass it to', 400);
      if (to.lunch) return refuse(`${to.name} is ${to.lunch}.`);
      const asked = { from: rider.employeeId, fromName: rider.name, to: to.employeeId, toName: to.name, at: new Date().toISOString() };
      return (await requestPass(id, asked)) ? NextResponse.json({ ok: true }) : refuse(CHANGED);
    }

    if (action === 'cancel' || action === 'decline') {
      const mine = action === 'cancel' ? pending?.from : pending?.to;
      if (!pending || mine !== rider.employeeId) return refuse(CHANGED);
      // Once the giver is waiting on the floor, declining would put the wait back on them.
      if (action === 'decline' && pending.handover) return refuse(`${pending.fromName} is already waiting on the floor. Accept the order.`);
      return (await clearPassRequest(id, pending)) ? NextResponse.json({ ok: true }) : refuse(CHANGED);
    }

    if (action === 'accept') {
      if (!pending || pending.to !== rider.employeeId) return refuse(CHANGED);
      const note = lunchNote(await getExecutiveRow(rider.employeeId));
      if (note) return refuse(`You are ${note}.`);
      // With more executives further up, the relay carries on from here.
      const [allotment, colleagues] = await Promise.all([getAllotment(rider.storeId), listColleagues(rider.storeId, rider.employeeId)]);
      const free = (employeeId: string) => colleagues.find((c) => c.employeeId === employeeId && !c.lunch);
      const next = nextHandover(rider.employeeId, order.floor, allotment, (employeeId) => Boolean(free(employeeId)));
      const onward = next
        ? { from: rider.employeeId, fromName: rider.name, to: next.to, toName: free(next.to)!.name, atFloor: next.atFloor, at: new Date().toISOString() }
        : undefined;
      const result = await acceptPass(order, pending, onward);
      if (result === 'lunch') return refuse('End your lunch before taking an order.');
      return result === 'ok' ? NextResponse.json({ ok: true }) : refuse(CHANGED);
    }

    return refuse('Invalid request', 400);
  } catch (err) {
    console.error('Passing an order failed', err);
    return refuse('Could not pass the order', 500);
  }
}
