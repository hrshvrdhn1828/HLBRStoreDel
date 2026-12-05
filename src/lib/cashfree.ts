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

export function getCashfreeMode() {
  return getConfig().mode;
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

export function isOrderAlreadyExists(err: unknown): boolean {
  return err instanceof PaymentGatewayError && (err.httpStatus === 409 || err.code === 'order_already_exists');
}

/** What is kept about a successful payment: how it was paid, and the numbers that identify the transaction. */
export interface PaidDetails {
  channel: PaymentChannel;
  cfPaymentId?: string;
  bankReference?: string;
}

const transactionOf = (paid?: { cf_payment_id?: string | number; bank_reference?: string | null }) => ({
  ...(paid?.cf_payment_id ? { cfPaymentId: String(paid.cf_payment_id) } : {}),
  ...(paid?.bank_reference ? { bankReference: String(paid.bank_reference) } : {}),
});

/** How a paid Cashfree order was paid. A rider's QR is UPI, which is also assumed when this can't be read. */
export async function getPaidDetails(orderId: string): Promise<PaidDetails> {
  try {
    const payments = await cashfreeFetch<{ payment_status: string; payment_group?: string; cf_payment_id?: string | number; bank_reference?: string | null }[]>(
      `/orders/${encodeURIComponent(orderId)}/payments`,
      { method: 'GET' }
    );
    const paid = Array.isArray(payments) ? payments.find((p) => p.payment_status === 'SUCCESS') : undefined;
    const group = paid?.payment_group;
    if (group === 'wallet') return { channel: 'wallet', ...transactionOf(paid) };
    if (group === 'credit_card' || group === 'debit_card' || group === 'prepaid_card') return { channel: 'card', ...transactionOf(paid) };
    return { channel: 'upi', ...transactionOf(paid) };
  } catch (err) {
    console.error('Could not read the Cashfree payment', orderId, err);
    return { channel: 'upi' };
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
