import { NextRequest, NextResponse } from 'next/server';
import { riderDelivery, syncOrderPayment } from '@/lib/payments';
import { recordPayment } from '@/lib/db/orders';
import { DOOR_PAYMENT_CHANNELS } from '@/lib/constants';
import { doorBlock } from '@/lib/door';

type Params = { params: Promise<{ id: string }> };

/** Whether the order has been paid yet: polled while the customer scans the QR. */
export async function GET(_request: NextRequest, { params }: Params) {
  const { id } = await params;
  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const order = await syncOrderPayment(id);
    return NextResponse.json({ paid: order?.payments?.paymentStatus === 'paid' });
  } catch (err) {
    console.error('Payment status check failed', err);
    return NextResponse.json({ error: 'Could not check the payment' }, { status: 500 });
  }
}

/**
 * The rider records money received by hand: cash, or UPI to the store's own QR when this order's QR could not be made.
 * Such payments carry paymentRecordedBy (the rider); ones confirmed by Cashfree do not.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const channel = DOOR_PAYMENT_CHANNELS.find((c) => c.value === body?.paymentChannel)?.value;
  if (!channel) return NextResponse.json({ error: 'Choose how the customer paid' }, { status: 400 });

  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const blocked = doorBlock(found.order);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    // The customer may have paid the QR before handing over cash: don't take the money twice.
    // If Cashfree can't be reached (or its keys are wrong), cash must still be recordable.
    const current = await syncOrderPayment(id).catch((err) => {
      console.error('Could not check Cashfree before recording a payment', id, err);
      return null;
    });
    if (current?.payments?.paymentStatus === 'paid') {
      return NextResponse.json({ error: 'This order is already paid. Do not collect money again.' }, { status: 409 });
    }
    if (!(await recordPayment(found.order, channel, found.rider.employeeId))) {
      return NextResponse.json({ error: 'This order is already paid. Do not collect money again.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Record payment failed', err);
    return NextResponse.json({ error: 'Failed to record the payment' }, { status: 500 });
  }
}
