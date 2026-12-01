// Cashfree Payment Gateway API (server only), trimmed from SperdyWalkin's src/lib/cashfree.ts to what a rider needs.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PaymentChannel } from '@/types';

// Pinned API version; bump deliberately after checking Cashfree's changelog.
const API_VERSION = '2025-01-01';
const BASE_URLS = {
  sandbox: 'https://sandbox.cashfree.com/pg',
  production: 'https://api.cashfree.com/pg',
} as const;

const PLACEHOLDER_VALUES = new Set(['', 'not-configured']);

export class PaymentsNotConfiguredError extends Error {}

/** A gateway failure. `detail` is Cashfree's own message: shown only outside production. */
export class PaymentGatewayError extends Error {
  constructor(
    public detail?: string,
    public httpStatus?: number,
    public code?: string
  ) {
    super('Payment gateway error');
  }
}

/** Fails closed: a missing/placeholder key or unknown CASHFREE_ENV never falls back to sandbox. */
function getConfig() {
  const appId = process.env.CASHFREE_APP_ID?.trim() ?? '';
  const secret = process.env.CASHFREE_SECRET_KEY?.trim() ?? '';
  const mode = process.env.CASHFREE_ENV?.trim();
  if (PLACEHOLDER_VALUES.has(appId) || PLACEHOLDER_VALUES.has(secret)) {
    throw new PaymentsNotConfiguredError('CASHFREE_APP_ID / CASHFREE_SECRET_KEY are not set');
  }
  if (mode !== 'sandbox' && mode !== 'production') {
    throw new PaymentsNotConfiguredError('CASHFREE_ENV must be "sandbox" or "production"');
  }
  return { appId, secret, mode: mode as keyof typeof BASE_URLS };
}

export function isCashfreeConfigured(): boolean {
  try {
    getConfig();
    return true;
  } catch {
    return false;
  }
}

async function cashfreeFetch<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  const { appId, secret, mode } = getConfig();
  const res = await fetch(`${BASE_URLS[mode]}${path}`, {
    method: init.method,
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': API_VERSION,
      'x-client-id': appId,
      'x-client-secret': secret,
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Cashfree request failed', path, res.status, data);
    throw new PaymentGatewayError(
      typeof data?.message === 'string' ? data.message : undefined,
      res.status,
      typeof data?.code === 'string' ? data.code : undefined
    );
  }
  return data as T;
}

export interface CashfreeOrder {
  order_id: string;
  order_status: 'ACTIVE' | 'PAID' | 'EXPIRED' | 'TERMINATED' | 'TERMINATION_REQUESTED';
  order_amount: number;
  payment_session_id?: string;
}

export async function createCashfreeOrder(input: {
  orderId: string;
  amount: number;
  customerId: string;
  customerPhone: string;
  notifyUrl?: string;
  expiresAt: Date;
}): Promise<CashfreeOrder> {
  return cashfreeFetch<CashfreeOrder>('/orders', {
    method: 'POST',
    body: {
      order_id: input.orderId,
      order_amount: input.amount,
      order_currency: 'INR',
      customer_details: { customer_id: input.customerId, customer_phone: input.customerPhone },
      ...(input.notifyUrl ? { order_meta: { notify_url: input.notifyUrl } } : {}),
      // ISO 8601 without milliseconds, as Cashfree's docs show.
      order_expiry_time: input.expiresAt.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    },
  });
}

/** The Cashfree order, or null when none exists yet. */
export async function getCashfreeOrder(orderId: string): Promise<CashfreeOrder | null> {
  try {
    return await cashfreeFetch<CashfreeOrder>(`/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
  } catch (err) {
    if (err instanceof PaymentGatewayError && err.httpStatus === 404) return null;
    throw err;
  }
}

/**
 * A UPI QR ("data:image/png;base64,…") for the exact amount of a Cashfree order (Order Pay API, channel "qrcode").
 * Production needs Cashfree to approve seamless payments on the account (else `s2s_enabled_not_approved`).
 */
export async function createUpiQr(paymentSessionId: string): Promise<string> {
  const res = await cashfreeFetch<{ data?: { payload?: { qrcode?: string } } }>('/orders/sessions', {
    method: 'POST',
    body: { payment_session_id: paymentSessionId, payment_method: { upi: { channel: 'qrcode' } } },
  });
  const qrcode = res.data?.payload?.qrcode;
  if (typeof qrcode !== 'string' || !qrcode.startsWith('data:image/')) {
    throw new PaymentGatewayError('Cashfree returned no QR code');
  }
  return qrcode;
}

export function isOrderAlreadyExists(err: unknown): boolean {
  return err instanceof PaymentGatewayError && (err.httpStatus === 409 || err.code === 'order_already_exists');
}

/** How a paid Cashfree order was paid. A rider's QR is UPI, which is also assumed when this can't be read. */
export async function getPaidChannel(orderId: string): Promise<PaymentChannel> {
  try {
    const payments = await cashfreeFetch<{ payment_status: string; payment_group?: string }[]>(
      `/orders/${encodeURIComponent(orderId)}/payments`,
      { method: 'GET' }
    );
    const group = Array.isArray(payments) ? payments.find((p) => p.payment_status === 'SUCCESS')?.payment_group : undefined;
    if (group === 'wallet') return 'wallet';
    if (group === 'credit_card' || group === 'debit_card' || group === 'prepaid_card') return 'card';
    return 'upi';
  } catch {
    return 'upi';
  }
}

/** HMAC-SHA256(timestamp + rawBody) with the secret key, base64, compared in constant time. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, timestamp: string | null): boolean {
  if (!signature || !timestamp) return false;
  const { secret } = getConfig();
  const expected = createHmac('sha256', secret).update(timestamp + rawBody).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
