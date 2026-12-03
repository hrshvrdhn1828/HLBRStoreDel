import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { getOrder } from '@/lib/db/orders';
import { photosEnabled, streamPhoto } from '@/lib/s3';

/** The floor photo of a handover (`?pass=<n>`, or the one still waiting), for the two executives in it. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  const order = await getOrder((await params).id);
  const index = request.nextUrl.searchParams.get('pass');
  const pass = order && order.storeId === rider.storeId ? (index === null ? order.passRequest : order.passes?.[Number(index)]) : undefined;
  const key = pass && (pass.from === rider.employeeId || pass.to === rider.employeeId) ? ('handover' in pass ? pass.handover?.photoKey : (pass as { photoKey?: string }).photoKey) : undefined;
  if (!key || !photosEnabled()) return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  try {
    return await streamPhoto(key);
  } catch (err) {
    console.error('Reading the floor photo failed', err);
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }
}
