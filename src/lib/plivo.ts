// Plivo "click to call" (server only): ring the person who tapped Call first, then bridge in the other one. Both see
// only the Sperdy virtual number. Same file in the storefront and the Delivery app: keep the copies alike.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Longest a connected call may last, in seconds. */
const CALL_LIMIT_SECONDS = 300;
/** How long after placing a call its answer URL still works. */
const TOKEN_TTL_MS = 5 * 60 * 1000;

function config() {
  const authId = process.env.PLIVO_AUTH_ID?.trim();
  const authToken = process.env.PLIVO_AUTH_TOKEN?.trim();
  const from = process.env.PLIVO_FROM_NUMBER?.replace(/\D/g, '');
  // The public URL must be configured, never taken from request headers: whoever controls the answer URL controls
  // what the call dials.
  const baseUrl = process.env.APP_BASE_URL?.trim().replace(/\/$/, '');
  return authId && authToken && from && baseUrl ? { authId, authToken, from, baseUrl } : null;
}

export const isCallingConfigured = () => config() !== null;

/** "9876543210", "+91 98765 43210" or "919876543210" -> "919876543210"; null for anything but an Indian mobile. */
export function indianMobile(raw: unknown): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const m = /^(?:91)?([6-9]\d{9})$/.exec(digits);
  return m ? `91${m[1]}` : null;
}

const sign = (body: string, key: string) => createHmac('sha256', key).update(body).digest('base64url');

/** The order a call is about, readable back from the answer URL only if we signed it and it is fresh. */
export function readCallToken(token: string | null): string | null {
  const c = config();
  if (!c || !token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body, c.authToken));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { o, e } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { o: string; e: number };
    return Date.now() < e ? o : null;
  } catch {
    return null;
  }
}

/** Rings `to`; when they answer, Plivo asks /api/calls/answer whom to connect. Throws with Plivo's reason. */
export async function startCall(to: string, orderId: string): Promise<void> {
  const c = config();
  if (!c) throw new Error('Calling is not configured');
  const body = Buffer.from(JSON.stringify({ o: orderId, e: Date.now() + TOKEN_TTL_MS })).toString('base64url');
  const res = await fetch(`https://api.plivo.com/v1/Account/${c.authId}/Call/`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.authId}:${c.authToken}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: c.from,
      to,
      answer_url: `${c.baseUrl}/api/calls/answer?t=${body}.${sign(body, c.authToken)}`,
      answer_method: 'POST',
      time_limit: CALL_LIMIT_SECONDS,
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(`Plivo refused the call (HTTP ${res.status}): ${data?.error ?? 'no reason given'}`);
  }
}

const xml = (body: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>${body}</Response>`, {
    headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/** Answer XML that bridges in the other party. */
export const connectTo = (number: string) =>
  xml(`<Dial callerId="${config()?.from}" timeLimit="${CALL_LIMIT_SECONDS}"><Number>${number}</Number></Dial>`);

/** Answer XML that says something (our own fixed text only) and ends the call. */
export const say = (message: string) => xml(`<Speak>${message}</Speak>`);
