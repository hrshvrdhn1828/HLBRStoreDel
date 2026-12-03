import { NextRequest, NextResponse } from 'next/server';
import { riderDelivery } from '@/lib/payments';
import { markArrived } from '@/lib/db/orders';
import { arrivalPhotoKey, photosEnabled, savePhoto } from '@/lib/s3';

const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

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

    const photo = (await request.formData().catch(() => null))?.get('photo');
    if (!(photo instanceof Blob) || photo.size === 0) return NextResponse.json({ error: 'Take a photo first' }, { status: 400 });
    if (photo.size > MAX_PHOTO_BYTES) return NextResponse.json({ error: 'The photo is too large' }, { status: 413 });
    const bytes = new Uint8Array(await photo.arrayBuffer());
    // The app sends JPEG; check the file really starts like one.
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return NextResponse.json({ error: 'The photo must be a JPEG image' }, { status: 400 });

    const key = arrivalPhotoKey(order.storeId, order.orderId, at);
    await savePhoto(key, bytes);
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
