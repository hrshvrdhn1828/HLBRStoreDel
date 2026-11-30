import { SignJWT } from 'jose';

const TOKEN_TTL_SECONDS = 120; // only has to survive the WebSocket handshake

/**
 * Whether live delivery alerts are set up: a real wss:// URL and a signing secret of at least 32 characters. Anything
 * else (unset, empty, or a placeholder such as "off") means "not configured".
 */
export function realtimeConfig(): { url: string; secret: string } | null {
  const url = process.env.REALTIME_WS_URL?.trim();
  const secret = process.env.REALTIME_SECRET?.trim();
  return url?.startsWith('wss://') && secret && secret.length >= 32 ? { url, secret } : null;
}

/**
 * A short-lived token the browser hands to the WebSocket's $connect route (browsers can't set headers on a WebSocket).
 * Same format as the Coord app's (the connection Lambda lives in HLBRStoreCoord/realtime); `app: 'del'` limits the
 * connection to this executive's own deliveries.
 */
export async function createRealtimeToken(secret: string, claims: { storeId: string; employeeId: string }): Promise<string> {
  return new SignJWT({ ...claims, app: 'del' })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience('hlbr-realtime')
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(new TextEncoder().encode(secret));
}
