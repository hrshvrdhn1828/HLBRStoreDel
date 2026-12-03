import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { getOrder } from '@/lib/db/orders';
import { photosEnabled, streamPhoto } from '@/lib/s3';

/** An executive can look again at a photo they took (say, after a complaint about it). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const order = await getOrder((await params).id);
  if (!order || order.storeId !== rider.storeId || order.arrivedBy !== rider.employeeId || !order.arrivalPhotoKey || !photosEnabled()) {
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }
  try {
    return await streamPhoto(order.arrivalPhotoKey);
  } catch (err) {
    console.error('Reading the arrival photo failed', err);
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }
}
