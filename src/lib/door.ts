// A customer with a problem at the door. The rider flags an unpaid parcel; the customer then reports it on their phone
// ("Issues with Parcel" in HLBRStore), which the store handles in HLBRStoreCoord. Pure, so it can be tested.
import type { Order } from '@/types';

export const ISSUE_LABELS = { wrong: 'Incorrect product', damaged: 'Spoiled product', missing: 'Missing product' } as const;

type Door = Pick<Order, 'issue' | 'doorFlag' | 'payments' | 'status' | 'arrivedAt'>;

/** A parcel problem from the door that is still to be settled. */
export const openDoorIssue = (order: Pick<Order, 'issue'>) => (order.issue?.atDoor && order.issue.state === 'replace' ? order.issue : undefined);

/** Why no money or passcode may be taken for this order now, or null. */
export function doorBlock(order: Door): string | null {
  if (openDoorIssue(order)) return 'The customer has reported a problem with this parcel. Wait for the store.';
  if (order.doorFlag && order.payments?.paymentStatus !== 'paid') return 'You marked a problem with this parcel. If there is no issue, tap “No issue: continue delivery” first.';
  return null;
}

/** Whether the rider can say the customer has issues: arrived with an unpaid parcel, nothing flagged or reported yet. */
export const canFlag = (order: Door) =>
  order.status === 'dispatched' && Boolean(order.arrivedAt) && order.payments?.paymentStatus !== 'paid' && !order.doorFlag && !order.issue;
