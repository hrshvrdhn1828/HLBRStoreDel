import { NextRequest, NextResponse } from 'next/server';
import { createCashfreeOrder, createUpiQr, getCashfreeOrder, isOrderAlreadyExists, PaymentGatewayError, PaymentsNotConfiguredError } from '@/lib/cashfree';
import { riderDelivery, syncOrderPayment } from '@/lib/payments';
import { DEV_MODE } from '@/lib/dev-mode';

/** Long enough for any delivery run: an expired Cashfree order can't be reused for the same order id. */
const PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Dev mode has no gateway: a stand-in picture. */
const DEV_QR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f5f5f4"/><text x="100" y="105" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#78716c">DEV QR</text></svg>'
  );

/** Public base URL for Cashfree's webhook: APP_BASE_URL if set, else from the proxy's forwarded headers. */
function baseUrl(request: NextRequest): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  const proto = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** A UPI QR for this order's exact amount, for the customer to scan at the door. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const found = await riderDelivery(id);
    if ('error' in found) return NextResponse.json({ error: found.error }, { status: found.status });
    const { order } = found;
    if (order.payments?.paymentStatus === 'paid') return NextResponse.json({ paid: true });
    if (DEV_MODE) return NextResponse.json({ image: DEV_QR, dev: true });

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
    return NextResponse.json({ image: await createUpiQr(sessionId) });
  } catch (err) {
    console.error('Making the UPI QR failed', err);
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
