import { NextResponse } from 'next/server';
import { markDoorQr } from '@/lib/db/orders';
import { doorBlock } from '@/lib/door';
import { riderDelivery } from '@/lib/payments';

/** "Collect Payment": from this moment the order is paid to the executive only, so the customer's Pay Now is closed. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const { order } = found;
    if (order.payments?.paymentStatus === 'paid') return NextResponse.json({ paid: true });
    const blocked = doorBlock(order);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    await markDoorQr(order.orderId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Starting the collection failed', err);
    return NextResponse.json({ error: 'Could not start collecting. Try again.' }, { status: 500 });
  }
}
