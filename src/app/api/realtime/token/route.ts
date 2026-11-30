import { NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { createRealtimeToken, realtimeConfig } from '@/lib/realtime/token';

export const dynamic = 'force-dynamic';

// Hands the signed-in executive a short-lived token + the WebSocket URL for delivery alerts.
// `enabled: false` (dev mode, or REALTIME_* not set) tells the page to carry on without them.
export async function GET() {
  const rider = await getCurrentRider();
  if (!rider) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const config = realtimeConfig();
  if (!config) return NextResponse.json({ enabled: false });

  const token = await createRealtimeToken(config.secret, {
    storeId: rider.storeId,
    employeeId: rider.employeeId,
  });
  return NextResponse.json({ enabled: true, url: config.url, token }, { headers: { 'Cache-Control': 'no-store' } });
}
