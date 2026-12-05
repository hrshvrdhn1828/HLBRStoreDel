import PasscodeForm from '@/components/PasscodeForm';
import CollectPayment from '@/components/CollectPayment';
import PaymentInfo from '@/components/PaymentInfo';
import CallButton from '@/components/CallButton';
import ArrivalPhoto from '@/components/ArrivalPhoto';
import { IncomingPass, PassOrder } from '@/components/PassControls';
import type { Colleague } from '@/lib/db/team';
import PassLines from '@/components/PassLines';
import { formatDuration } from '@/lib/duration';
import { passLegs } from '@/lib/passes';
import DoorProblem from '@/components/DoorProblem';
import { canFlag, openDoorIssue } from '@/lib/door';
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus';
import type { RiderOrder } from '@/types';

/** Neighbouring orders take turns between these, so where one ends and the next begins is plain at a glance. */
const TONES = [
  { card: 'border-blue-600 bg-blue-50', head: 'border-blue-600 bg-blue-100' },
  { card: 'border-amber-500 bg-amber-50', head: 'border-amber-500 bg-amber-200' },
];

export default function OrderCard({ order, photos, door, me, colleagues, names, position }: { order: RiderOrder; photos: boolean; door: boolean; me: string; colleagues: Colleague[]; names: Record<string, string>; position: number }) {
  const tone = TONES[position % TONES.length];
  const delivered = order.status === 'delivered';
  const running = order.status === 'dispatched';
  // Assigned but not dispatched yet: shown so it is expected, with nothing to do on it.
  const assigned = !delivered && !running;
  // Someone else's order that they are asking this executive to take: nothing to do on it but answer.
  const incoming = running && order.passRequest?.to === me && order.assignedTo !== me ? order.passRequest : undefined;
  const mine = running && order.assignedTo === me;
  const pass = running ? order.passes?.at(-1) : undefined;
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });
  // The arrival photo comes first: payment and passcode follow it.
  // While a handover is waiting, the holder doesn't arrive or collect: a photo there would stop the time too early.
  const handingOver = mine && Boolean(order.passRequest) && !order.arrivedAt;
  const needsPhoto = running && !incoming && !handingOver && photos && !order.arrivedAt;
  const complaint = order.photoComplaint;
  const paid = order.payments?.paymentStatus === 'paid';
  // A problem at the door replaces payment and passcode until it is settled.
  const reported = running && Boolean(openDoorIssue(order));
  const flagged = running && Boolean(order.doorFlag) && !paid && !order.issue;
  const doorShown = running && !incoming && (reported || flagged || (door && canFlag(order)));
  // A passed order shows its total inside the breakdown, with each executive's part.
  const passed = passLegs(order.passes, order.dispatchedAt).length > 0;

  return (
    <article aria-label={`Order ${order.orderNumber}`} className={`flex flex-col gap-3 overflow-hidden rounded-2xl border-4 p-3 shadow-md ${tone.card}`}>
      <header className={`-mx-3 -mt-3 border-b-4 px-3 py-2 ${tone.head}`}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-wide text-stone-700">Order ID</p>
          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
              delivered ? 'bg-green-700 text-white' : running ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
            }`}
          >
            {delivered ? ORDER_STATUS_LABELS.delivered : running ? 'Running' : 'Assigned'}
          </span>
        </div>
        <h2 className="break-all text-[min(1.5rem,6.6vw)] font-extrabold leading-tight tracking-wide text-stone-900">{order.orderNumber}</h2>
      </header>

      <div>
        <p className="text-base font-bold text-stone-900">
          {order.customerName} · Floor {order.floor}
        </p>
        <p className="text-sm text-stone-700">{order.unitNo}</p>
        <p className="mt-1 text-xs text-stone-500">
          {new Date(order.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </p>
      </div>

      {running && order.dispatchedAt && (
        <p className="text-xs font-semibold text-red-700">
          Dispatched at {time(order.dispatchedAt)}
          {pass && pass.to === order.assignedTo && ` · passed to you at ${time(pass.at)}`}
        </p>
      )}

      {delivered && !passed && order.deliverySeconds !== undefined && (
        <p className="rounded-md bg-fuchsia-700 px-3 py-2 text-center text-base font-bold text-white">Delivery time: {formatDuration(order.deliverySeconds)}</p>
      )}
      {running && order.arrivedAt && (
        <p className="rounded-md bg-fuchsia-50 px-3 py-2 text-sm font-bold text-fuchsia-800">
          Arrived{order.deliverySeconds !== undefined ? ` in ${formatDuration(order.deliverySeconds)}` : ''}. Now call the customer.
        </p>
      )}
      <PassLines
        orderId={order.orderId}
        passes={order.passes}
        dispatchedAt={order.dispatchedAt}
        arrivedAt={order.arrivedAt}
        delivered={delivered}
        me={me}
        nameOf={(id) => (id === me ? 'You' : (names[id] ?? id))}
      />
      {complaint && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          Photo complaint: {complaint.reason} —{' '}
          {complaint.status === 'open' ? 'under review' : complaint.status === 'removed' ? 'upheld, left out of your average' : 'rejected'}
          {complaint.reviewNote ? ` (${complaint.reviewNote})` : ''}
        </p>
      )}

      {order.issue?.state === 'replacing' && !delivered && (
        <div className="rounded-lg border-2 border-red-600 bg-white p-3 text-sm text-stone-900">
          <p className="font-bold text-red-700">Replacement delivery</p>
          {order.issue.packOnly ? (
            <>
              <p>Hand over only:</p>
              {order.issue.items.map((i) => <p key={i.productId} className="font-semibold">{i.name} × {i.qty}</p>)}
              <p className="text-xs text-stone-600">The customer already has the rest.</p>
            </>
          ) : (
            <p>Hand over the whole order.</p>
          )}
        </div>
      )}

      <PaymentInfo payments={order.payments} amount={order.orderTotal} />

      {incoming && <IncomingPass orderId={order.orderId} fromName={incoming.fromName} atFloor={incoming.atFloor} reachedAt={incoming.handover?.at} />}

      {needsPhoto && <ArrivalPhoto orderId={order.orderId} />}

      {/* The number is never shown: the rider calls through the virtual number. */}
      {running && !incoming && <CallButton orderId={order.orderId} label="Call customer" />}

      {mine && !order.arrivedAt && <PassOrder order={order} colleagues={colleagues} photos={photos} />}

      <div className="rounded-lg border border-stone-200 bg-white p-3">
        {order.items.map((item) => (
          <div key={item.productId} className="flex justify-between py-0.5 text-sm text-stone-700">
            <span>
              {item.name} × {item.qty}
            </span>
            <span>₹{item.price * item.qty}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-stone-200 pt-1 text-xs text-stone-500">
          <span>Platform fee (incl. all taxes)</span>
          <span>{order.deliveryFee === 0 ? 'Free' : `₹${order.deliveryFee}`}</span>
        </div>
      </div>

      {running && !order.assignedTo && (
        <p className="text-xs text-amber-700">
          Not assigned to anyone yet — confirm with the coordinator before taking it.
        </p>
      )}

      {doorShown && <DoorProblem order={order} me={me} />}

      {reported || flagged ? null : delivered ? (
        order.deliveredAt && (
          <p className="text-xs text-stone-500">
            Delivered {new Date(order.deliveredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
          </p>
        )
      ) : assigned ? (
        <p className="border-t border-stone-300 pt-3 text-xs font-semibold text-blue-700">Waiting for dispatch.</p>
      ) : needsPhoto || incoming || handingOver ? null : paid ? (
        <PasscodeForm orderId={order.orderId} />
      ) : (
        <CollectPayment orderId={order.orderId} amount={order.orderTotal} />
      )}
    </article>
  );
}
