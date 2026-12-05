import { getCashfreeOrder, getPaidDetails, isCashfreeConfigured } from '@/lib/cashfree';
import { getOrder, recordPayment } from '@/lib/db/orders';
import { DEV_MODE } from '@/lib/dev-mode';
import { getCurrentRider } from '@/lib/auth/rider';
import type { Order, Rider } from '@/types';

/**
 * Brings an unpaid order in line with Cashfree, asking Cashfree directly rather than trusting a webhook body. Used by
 * the webhook, the rider's status poll and before a payment is recorded by hand. Does nothing for a paid order.
 */
export async function syncOrderPayment(orderId: string): Promise<Order | null> {
  const order = await getOrder(orderId);
  if (!order || DEV_MODE || !isCashfreeConfigured()) return order;

  const alreadyPaid = order.payments?.paymentStatus === 'paid';
  // Paid by hand (cash, or the store's own QR) yet maybe also through our QR: look, so a double payment is logged.
  if (alreadyPaid && !order.payments?.paymentRecordedBy) return order;

  const cf = await getCashfreeOrder(orderId);
  if (!cf || cf.order_status !== 'PAID') return order;
  if (alreadyPaid) {
    console.error('POSSIBLE DOUBLE PAYMENT: recorded by hand, and also paid through Cashfree', orderId);
    return order;
  }
  // Never mark paid for a different amount than the order's.
  if (Number(cf.order_amount) !== order.orderTotal) {
    console.error('Cashfree amount mismatch', orderId, cf.order_amount, order.orderTotal);
    return order;
  }
  const { channel, ...transaction } = await getPaidDetails(orderId);
  await recordPayment(order, channel, undefined, transaction);
  return getOrder(orderId);
}

/** The signed-in rider and an order they are out delivering, or why not (status and message). */
export async function riderDelivery(orderId: string): Promise<{ rider: Rider; order: Order } | { status: number; error: string }> {
  const rider = await getCurrentRider();
  if (!rider) return { status: 401, error: 'Not authenticated' };
  const order = await getOrder(orderId);
  if (!order || order.storeId !== rider.storeId) return { status: 404, error: 'Order not found' };
  if (order.status !== 'dispatched') return { status: 409, error: 'This order is not out for delivery' };
  if (order.assignedTo && order.assignedTo !== rider.employeeId) {
    return { status: 403, error: 'This order is assigned to another delivery executive' };
  }
  return { rider, order };
}
