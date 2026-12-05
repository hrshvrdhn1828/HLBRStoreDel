import { NextRequest, NextResponse } from 'next/server';
import { createCashfreeOrder, getCashfreeMode, getCashfreeOrder, isOrderAlreadyExists, PaymentGatewayError, PaymentsNotConfiguredError } from '@/lib/cashfree';
import { riderDelivery, syncOrderPayment } from '@/lib/payments';
import { DEV_MODE } from '@/lib/dev-mode';
import { doorBlock } from '@/lib/door';

/** Long enough for any delivery run: an expired Cashfree order can't be reused for the same order id. */
const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Public base URL for Cashfree's webhook: APP_BASE_URL if set, else from the proxy's forwarded headers. */
function baseUrl(request: NextRequest): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/**
 * The payment session for this order's exact amount: the rider's screen draws Cashfree's UPI QR from it
 * (CashfreeUpiQr), for the customer to scan at the door.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const { order } = found;
    if (order.payments?.paymentStatus === 'paid') return NextResponse.json({ paid: true });
    const blocked = doorBlock(order);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    if (DEV_MODE) return NextResponse.json({ dev: true }); // no gateway: the screen shows a "mark paid" button

    const mode = getCashfreeMode(); // fails first if payments aren't configured

    const base = baseUrl(request);
    let sessionId: string | undefined;
    try {
      const created = await createCashfreeOrder({
        orderId: order.orderId,
        amount: order.orderTotal,
        customerId: order.userId ?? order.orderId,
        // Stored with the country code ("91XXXXXXXXXX"); Cashfree takes the 10 digits.
        customerPhone: order.mobileNumber.slice(-10),
        // Cashfree only accepts https webhook URLs; locally the status poll is enough.
        notifyUrl: base.startsWith('https://') ? `${base}/api/payments/webhook` : undefined,
        expiresAt: new Date(Date.now() + PAYMENT_WINDOW_MS),
      });
      sessionId = created.payment_session_id;
    } catch (err) {
      if (!isOrderAlreadyExists(err)) throw err;
      // The QR was opened before for this order: reuse the Cashfree order.
      const existing = await getCashfreeOrder(order.orderId);
      if (existing?.order_status === 'PAID') {
        const synced = await syncOrderPayment(order.orderId);
        if (synced?.payments?.paymentStatus === 'paid') return NextResponse.json({ paid: true });
        return NextResponse.json({ error: 'Cashfree shows a payment that does not match this order. Contact the coordinator.' }, { status: 409 });
      }
      if (existing?.order_status === 'ACTIVE' && Number(existing.order_amount) === order.orderTotal) {
        sessionId = existing.payment_session_id;
      }
    }
    if (!sessionId) return NextResponse.json({ error: 'A QR can no longer be made for this order' }, { status: 409 });
    return NextResponse.json({ sessionId, mode });
  } catch (err) {
    console.error('Starting the UPI QR payment failed', err);
    // Outside production, say why, so setup problems are visible on the phone.
    const reason =
      process.env.CASHFREE_ENV?.trim() !== 'production'
        ? err instanceof PaymentsNotConfiguredError
          ? err.message
          : err instanceof PaymentGatewayError
            ? err.detail
            : undefined
        : undefined;
    return NextResponse.json({ error: `Could not make the QR${reason ? `: ${reason}` : ''}` }, { status: 502 });
  }
}
