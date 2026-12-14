import { isWorking } from '@/lib/availability';
import { listOrdersByStatus, listReturns } from '@/lib/db/orders';
import type { Rider } from '@/types';

/**
 * Whether this account may use the app now. A substitute may on the days of their cover, and after it (ended early, say,
 * because the executive is back) only while they still hold something: an order out with them, or goods on the way back
 * to the store. Nothing new reaches them then, as the store no longer lists them.
 */
export async function mayUseApp(rider: Rider): Promise<boolean> {
  if (isWorking(rider)) return true;
  if (!rider.storeId) return false;
  const out = await listOrdersByStatus(rider.storeId, ['dispatched']);
  if (out.some((o) => o.assignedTo === rider.employeeId)) return true;
  // Returns only matter if the orders query found nothing; failing to read them must not lock anyone in or out wrongly.
  const back = await listReturns(rider.storeId).catch(() => []);
  return back.some((o) => o.parcelReturn?.holder === rider.employeeId);
}
