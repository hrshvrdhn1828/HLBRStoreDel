import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { getOrder, saveReturn } from '@/lib/db/orders';
import { listColleagues } from '@/lib/db/team';
import { markReached, pendingReturn, receiverOf } from '@/lib/returns';
import { arrivalPhotoKey, photosEnabled, savePhoto, streamPhoto } from '@/lib/s3';
import { readPhoto } from '@/lib/photoUpload';

type Params = { params: Promise<{ id: string }> };

async function myOrder(id: string) {
  const rider = await getCurrentRider();
  if (!rider) return { error: 'Not authenticated', status: 401 } as const;
  const order = await getOrder(id);
  const current = order && order.storeId === rider.storeId ? pendingReturn(order) : undefined;
  if (!order || !current) return { error: 'There is nothing being returned on this order', status: 409 } as const;
  return { rider, order, current } as const;
}

/** The holder has reached the handover floor on the way down: a photo of the floor number, and the time. */
export async function POST(request: NextRequest, { params }: Params) {
  const at = new Date();
  try {
    const found = await myOrder((await params).id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const { rider, order, current } = found;
    if (current.holder !== rider.employeeId) return NextResponse.json({ error: 'Only whoever has the goods can do this' }, { status: 403 });
    if (!photosEnabled()) return NextResponse.json({ error: 'Photos are not set up yet' }, { status: 503 });
    if (current.reached) return NextResponse.json({ error: 'The floor photo is already uploaded' }, { status: 409 });
    const team = await listColleagues(rider.storeId, '');
    const to = receiverOf(current, (id) => team.some((c) => c.employeeId === id && !c.lunch));
    if (!to) return NextResponse.json({ error: 'There is nobody to hand over to: take it to the store' }, { status: 409 });

    const photo = await readPhoto(request);
    if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status });
    const key = arrivalPhotoKey(order.storeId, `${order.orderId}-return`, at);
    await savePhoto(key, photo.bytes);
    if (!(await saveReturn(order.orderId, current.rev, markReached(current, to, at.toISOString(), key)))) {
      return NextResponse.json({ error: 'This return has changed. Refresh and check it.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Return floor photo failed', err);
    return NextResponse.json({ error: 'Could not upload the photo. Try again.' }, { status: 500 });
  }
}

/** That floor photo, for the two executives in the handover. */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const found = await myOrder((await params).id);
    const reached = 'error' in found ? undefined : found.current.reached;
    if ('error' in found || !reached || ![found.current.holder, reached.to].includes(found.rider.employeeId) || !photosEnabled()) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
    }
    return await streamPhoto(reached.photoKey);
  } catch (err) {
    console.error('Reading the return floor photo failed', err);
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }
}
