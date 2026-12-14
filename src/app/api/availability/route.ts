import { NextRequest, NextResponse } from 'next/server';
import { getCurrentRider } from '@/lib/auth/rider';
import { getExecutiveRow, setOnDuty } from '@/lib/db/availability';
import { isWorking, onLeave } from '@/lib/availability';
import { dutyCheckOn } from '@/lib/dutyCheckOn';

const refuse = (error: string, status = 409) => NextResponse.json({ error }, { status });

/** A delivery executive switches themselves on or off for new orders. */
export async function POST(request: NextRequest) {
  const rider = await getCurrentRider();
  if (!rider) return refuse('Not authenticated', 401);
  if (!dutyCheckOn()) return refuse('Not in use yet');
  const body = await request.json().catch(() => null);
  if (typeof body?.on !== 'boolean') return refuse('Invalid request', 400);

  try {
    if (body.on) {
      if (!isWorking(rider)) return refuse('Your cover has ended, so you can’t take new orders.');
      if (onLeave(await getExecutiveRow(rider.employeeId))) return refuse('You are on leave. Ask the central coordinator to end the cover first.');
    }
    await setOnDuty(rider.employeeId, body.on);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Changing availability failed', err);
    return refuse('Could not change your availability', 500);
  }
}
