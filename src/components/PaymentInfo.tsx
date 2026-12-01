import type { Order, PaymentChannel, PaymentMethod } from '@/types';

// The same file in every Sperdy panel: keep the copies alike.
const CHANNELS: Record<PaymentChannel, string> = { upi: 'UPI', cash: 'Cash', card: 'Card', wallet: 'Wallet' };

/** Method and channel in words, including orders paid before channels existed ("cash", "online_upi", …). */
function describe(method?: PaymentMethod, channel?: PaymentChannel): { method?: string; channel?: string } {
  const legacy: Partial<Record<PaymentMethod, [string, string?]>> = {
    cash: ['At counter', 'Cash'],
    online_upi: ['Online', 'UPI'],
    online_card: ['Online', 'Card'],
    online_wallet: ['Online', 'Wallet'],
    online_netbanking: ['Online', 'Net banking'],
    online_paylater: ['Online', 'Pay later'],
  };
  const old = method && legacy[method];
  const name = method === 'pod' ? 'Pay on delivery' : method === 'counter' ? 'At counter' : method === 'online' ? 'Online' : old?.[0];
  return { method: name, channel: channel ? CHANNELS[channel] : old?.[1] };
}

/** The amount of an order with its payment status, method and channel, made to be read at a glance. */
export default function PaymentInfo({ payments, amount, compact = false }: { payments?: Order['payments']; amount: number; compact?: boolean }) {
  const paid = payments?.paymentStatus === 'paid';
  const pending = payments?.paymentStatus === 'pending';
  const { method, channel } = describe(payments?.paymentMethod, payments?.paymentChannel);
  // A missing status says nothing either way (older orders), so it is neither paid nor due.
  const tone = paid ? 'border-green-600 bg-green-50' : pending ? 'border-amber-500 bg-amber-50' : 'border-stone-300 bg-stone-50';
  const badge = paid ? 'bg-green-600 text-white' : pending ? 'bg-amber-400 text-amber-950' : 'bg-stone-300 text-stone-700';

  return (
    <div className={`flex flex-col gap-1 rounded-lg border-2 text-left ${tone} ${compact ? 'p-1.5' : 'p-2.5'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className={`rounded-md px-2 py-0.5 font-extrabold uppercase tracking-wide ${badge} ${compact ? 'text-[11px]' : 'text-sm'}`}>
          {paid ? 'Paid' : pending ? 'Payment pending' : 'Not recorded'}
        </span>
        <span className={`font-extrabold text-stone-900 ${compact ? 'text-base' : 'text-2xl'}`}>₹{amount}</span>
      </div>
      {(method || channel) && (
        <div className={`flex flex-wrap gap-1 font-bold text-stone-800 ${compact ? 'text-[11px]' : 'text-sm'}`}>
          {method && <span className="rounded-md border border-stone-300 bg-white px-1.5 py-0.5">{method}</span>}
          {channel && <span className="rounded-md border border-stone-300 bg-white px-1.5 py-0.5">{channel}</span>}
        </div>
      )}
      {!compact && paid && payments?.paidAt && (
        <span className="text-xs text-stone-600">
          Paid on {new Date(payments.paidAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
        </span>
      )}
    </div>
  );
}
