import type { OrderStatus, RiderOrder } from '@/types';

/** Before dispatch: an executive may already be assigned (see HLBRStoreCoord). */
export const ASSIGNED_STATUSES: OrderStatus[] = ['preparing_order', 'packed'];

/**
 * Whether a delivery executive should see and work on this order.
 * - Dispatched: only the executive it's assigned to, and one asked to take it over. Orders dispatched before assignment existed
 *   have no assignee and stay visible to everyone so they can still be delivered.
 * - Packing or packed: only the executive already assigned to it, who sees it coming but can do nothing with it yet.
 * - Delivered: the executive who delivered it (or was assigned it), and any who passed it on.
 * Anything else isn't shown in this app.
 */
export function isVisibleToExecutive(order: RiderOrder, employeeId: string): boolean {
  // Someone asked to take a pass sees the order so they can accept it.
  if (order.status === 'dispatched') return !order.assignedTo || order.assignedTo === employeeId || order.passRequest?.to === employeeId;
  if (ASSIGNED_STATUSES.includes(order.status)) return order.assignedTo === employeeId;
  if (order.status === 'delivered') {
    // Whoever passed it on keeps it in their list too, to see their part of the time.
    return order.deliveredBy === employeeId || order.assignedTo === employeeId || Boolean(order.passes?.some((p) => p.from === employeeId));
  }
  return false;
}
