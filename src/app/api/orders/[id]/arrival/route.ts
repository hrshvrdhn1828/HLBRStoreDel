import { NextRequest, NextResponse } from 'next/server';
import { riderDelivery } from '@/lib/payments';
import { markArrived } from '@/lib/db/orders';
import { arrivalPhotoKey, photosEnabled, savePhoto } from '@/lib/s3';
import { readPhoto } from '@/lib/photoUpload';

/** The arrival photo (showing part of the delivery address): saves it and stops the delivery time. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Taken as the request arrives, so storing the photo doesn't count against the delivery boy.
  const at = new Date();
  const { id } = await params;
  try {
    const found = await riderDelivery(id); // signed in, own store, out for delivery, assigned to them
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    if (!photosEnabled()) return NextResponse.json({ error: 'Arrival photos are not set up yet' }, { status: 503 });
    const { order, rider } = found;
    if (order.arrivedAt) return NextResponse.json({ error: 'The arrival photo is already uploaded' }, { status: 409 });

    const photo = await readPhoto(request);
    if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status });

    const key = arrivalPhotoKey(order.storeId, order.orderId, at);
    await savePhoto(key, photo.bytes);
    const seconds = order.dispatchedAt ? Math.max(0, Math.round((at.getTime() - Date.parse(order.dispatchedAt)) / 1000)) : undefined;
    if (!(await markArrived(order, rider.employeeId, key, at.toISOString(), seconds))) {
      return NextResponse.json({ error: 'This order was just changed. Refresh and try again.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Arrival photo failed', err);
    return NextResponse.json({ error: 'Could not upload the photo. Try again.' }, { status: 500 });
  }
}
