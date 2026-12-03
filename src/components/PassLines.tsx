import { formatDuration } from '@/lib/duration';
import { passLegs, type PassTimes } from '@/lib/passes';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });

/** Each handover of an order: how long the giver took, and how long the other took to accept after a floor photo. */
export default function PassLines({ orderId, passes, dispatchedAt, nameOf = (id) => id, show = () => true }: { orderId: string; passes?: PassTimes[]; dispatchedAt?: string; nameOf?: (id: string) => string; show?: (pass: PassTimes) => boolean }) {
  return passLegs(passes, dispatchedAt).filter(({ pass }) => show(pass)).map(({ pass, index, held, waited }) => (
    <p key={pass.at} className="text-xs text-stone-600">
      Passed from {nameOf(pass.from)} to {nameOf(pass.to)} at {time(pass.at)}
      {held !== undefined && ` · ${nameOf(pass.from)} took ${formatDuration(held)}`}
      {waited !== undefined && <b className="text-amber-800"> · accepted {formatDuration(waited)} later, at {time(pass.acceptedAt!)}</b>}
      {pass.photoKey && (
        <a href={`/api/orders/${orderId}/handover-photo?pass=${index}`} target="_blank" rel="noopener noreferrer" className="ml-2 font-semibold underline">
          Floor photo
        </a>
      )}
    </p>
  ));
}
