import { NextRequest } from 'next/server';
import { getOrder } from '@/lib/db/orders';
import { connectTo, indianMobile, readCallToken, say } from '@/lib/plivo';

// Public: Plivo fetches this when the rider answers. Only a URL we signed names an order, and the number dialled is
// read from that order, never from the request.
export async function POST(request: NextRequest) {
  const orderId = readCallToken(request.nextUrl.searchParams.get('t'));
  const order = orderId ? await getOrder(orderId) : null;
  const customer = order?.status === 'dispatched' ? indianMobile(order.mobileNumber) : null;
  return customer ? connectTo(customer) : say('Sorry, this call can no longer be connected.');
}
