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
import { ORDER_STATUS_LABELS } from '@/lib/orderStatus';
import type { RiderOrder } from '@/types';

export default function OrderCard({ order, photos, me, colleagues, names }: { order: RiderOrder; photos: boolean; me: string; colleagues: Colleague[]; names: Record<string, string> }) {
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
  // A passed order shows its total inside the breakdown, with each executive's part.
  const passed = passLegs(order.passes, order.dispatchedAt).length > 0;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-stone-100 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-stone-400">Order #{order.orderNumber}</p>
          <p className="text-sm font-semibold text-stone-800">
            {order.customerName} · Floor {order.floor}
          </p>
          <p className="text-xs text-stone-400">{order.unitNo}</p>
          <p className="mt-1 text-xs text-stone-400">
            {new Date(order.createdAt).toLocaleString('en-IN')}
          </p>
        </div>
        <div className="text-right">
          <span
            className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
              delivered ? 'bg-grass-100 text-grass-700' : running ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
            }`}
          >
            {delivered ? ORDER_STATUS_LABELS.delivered : running ? 'Running' : 'Assigned'}
          </span>
        </div>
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

      <PaymentInfo payments={order.payments} amount={order.orderTotal} />

      {incoming && <IncomingPass orderId={order.orderId} fromName={incoming.fromName} atFloor={incoming.atFloor} reachedAt={incoming.handover?.at} />}

      {needsPhoto && <ArrivalPhoto orderId={order.orderId} />}

      {/* The number is never shown: the rider calls through the virtual number. */}
      {running && !incoming && <CallButton orderId={order.orderId} label="Call customer" />}

      {mine && !order.arrivedAt && <PassOrder order={order} colleagues={colleagues} photos={photos} />}

      <div className="rounded-lg bg-stone-50 p-3">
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

      {delivered ? (
        order.deliveredAt && (
          <p className="text-xs text-stone-500">
            Delivered {new Date(order.deliveredAt).toLocaleString('en-IN')}
          </p>
        )
      ) : assigned ? (
        <p className="border-t border-stone-100 pt-3 text-xs font-semibold text-blue-700">Waiting for dispatch.</p>
      ) : needsPhoto || incoming || handingOver ? null : paid ? (
        <PasscodeForm orderId={order.orderId} />
      ) : (
        <CollectPayment orderId={order.orderId} amount={order.orderTotal} />
      )}
    </div>
  );
}
