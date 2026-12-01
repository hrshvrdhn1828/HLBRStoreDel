import { NextRequest, NextResponse } from 'next/server';
import { riderDelivery } from '@/lib/payments';
import { claimCall } from '@/lib/db/orders';
import { indianMobile, isCallingConfigured, startCall } from '@/lib/plivo';
import { DEV_MODE } from '@/lib/dev-mode';

/** "Call customer": rings the rider's phone first, then the customer, through the virtual number. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await riderDelivery(id); // signed in, own store, out for delivery, assigned to them
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    if (DEV_MODE) return NextResponse.json({ ok: true });
    if (!isCallingConfigured()) return NextResponse.json({ error: 'Calling is not set up yet' }, { status: 503 });

    const riderNumber = indianMobile(found.rider.mobileNumber);
    if (!riderNumber) return NextResponse.json({ error: 'Your mobile number is not set up. Ask your coordinator.' }, { status: 409 });
    if (!indianMobile(found.order.mobileNumber)) return NextResponse.json({ error: 'The customer has no number to call' }, { status: 409 });
    if (!(await claimCall(id))) return NextResponse.json({ error: 'Please wait a little before calling again' }, { status: 429 });

    await startCall(riderNumber, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Call failed', err);
    return NextResponse.json({ error: 'Could not place the call' }, { status: 502 });
  }
}
