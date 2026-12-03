import { NextRequest, NextResponse } from 'next/server';
import { riderDelivery } from '@/lib/payments';
import { markHandover } from '@/lib/db/orders';
import { arrivalPhotoKey, photosEnabled, savePhoto } from '@/lib/s3';
import { readPhoto } from '@/lib/photoUpload';

/**
 * The giver has reached the handover floor: a photo of the floor number, and the time. The order's time moves to the
 * other executive from here, however much later they accept.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Taken as the request arrives, so storing the photo doesn't count against the delivery boy.
  const at = new Date();
  const { id } = await params;
  try {
    const found = await riderDelivery(id); // signed in, own store, out for delivery, assigned to them
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    if (!photosEnabled()) return NextResponse.json({ error: 'Photos are not set up yet' }, { status: 503 });
    const { order, rider } = found;
    const pending = order.passRequest;
    if (!pending || pending.from !== rider.employeeId || order.arrivedAt) return NextResponse.json({ error: 'This order has no handover waiting' }, { status: 409 });
    if (pending.handover) return NextResponse.json({ error: 'The floor photo is already uploaded' }, { status: 409 });

    const photo = await readPhoto(request);
    if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status });
    const key = arrivalPhotoKey(order.storeId, `${order.orderId}-handover`, at);
    await savePhoto(key, photo.bytes);
    if (!(await markHandover(order.orderId, pending, { at: at.toISOString(), photoKey: key }))) {
      return NextResponse.json({ error: 'This order was just changed. Refresh and try again.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Floor photo failed', err);
    return NextResponse.json({ error: 'Could not upload the photo. Try again.' }, { status: 500 });
  }
}
