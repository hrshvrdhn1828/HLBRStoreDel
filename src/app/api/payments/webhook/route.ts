import { NextRequest, NextResponse } from 'next/server';
import { verifyWebhookSignature } from '@/lib/cashfree';
import { syncOrderPayment } from '@/lib/payments';

// Public (Cashfree calls it, no session): trust comes from the signature, and the real status is re-fetched from
// Cashfree before anything changes. The signature covers the raw body bytes.
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  try {
    const valid = verifyWebhookSignature(rawBody, request.headers.get('x-webhook-signature'), request.headers.get('x-webhook-timestamp'));
    if (!valid) return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });

    const orderId = JSON.parse(rawBody)?.data?.order?.order_id;
    if (typeof orderId === 'string') await syncOrderPayment(orderId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Cashfree webhook failed', err);
    // 500 makes Cashfree retry later.
    return NextResponse.json({ error: 'Webhook failed' }, { status: 500 });
  }
}
