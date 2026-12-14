import { getSession } from '@/lib/auth/session';
import { getRider } from '@/lib/db/riders';
import { mayUseApp } from '@/lib/auth/access';
import type { Rider } from '@/types';

/**
 * The signed-in rider, or null. Verifies the JWT *and* that the account still exists,
 * so removing a rider from the table (or ending a substitute's cover) cuts off access immediately instead of at token expiry.
 * Every page and API route must go through this — src/proxy.ts only checks the cookie exists.
 */
export async function getCurrentRider(): Promise<Rider | null> {
  const session = await getSession();
  if (!session) return null;
  const rider = await getRider(session.employeeId);
  // A substitute is signed out once their cover is over and they hold nothing more.
  return rider && (await mayUseApp(rider)) ? rider : null;
}
