import { NextRequest, NextResponse } from 'next/server';
import { setDoorFlag } from '@/lib/db/orders';
import { canFlag } from '@/lib/door';
import { doorOn } from '@/lib/doorOn';
import { riderDelivery, syncOrderPayment } from '@/lib/payments';

type Params = { params: Promise<{ id: string }> };

async function change(id: string, flagged: boolean) {
  if (!doorOn()) return NextResponse.json({ error: 'This is not switched on here' }, { status: 503 });
  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    let { order } = found;
    if (flagged) {
      // The customer may just have paid online: then they report it themselves, and no flag is needed.
      order = (await syncOrderPayment(id).catch(() => null)) ?? order;
      if (!canFlag(order)) return NextResponse.json({ error: 'This order can’t be marked now. Refresh and check it.' }, { status: 409 });
    }
    if (!(await setDoorFlag(id, found.rider.employeeId, flagged))) {
      return NextResponse.json({ error: 'The order has changed. Refresh and check it.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Marking a parcel problem failed', err);
    return NextResponse.json({ error: 'Could not save. Try again.' }, { status: 500 });
  }
}

/** "Customer Has Issues in Accepting". */
export async function POST(_request: NextRequest, { params }: Params) {
  return change((await params).id, true);
}

/** "No issue: continue delivery": only while the customer hasn't sent a report. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  return change((await params).id, false);
}
