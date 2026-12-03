import { formatDuration } from '@/lib/duration';
import { finalLeg, passLegs, type PassTimes } from '@/lib/passes';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });

/**
 * Each handover of an order: how long the giver took, and how long the other took to accept after a floor photo. Once
 * arrived, also how long the last one took to the customer (counted from the pass, so including any wait to accept).
 */
export default function PassLines({ orderId, passes, dispatchedAt, arrivedAt, nameOf = (id) => id, show = () => true }: { orderId: string; passes?: PassTimes[]; dispatchedAt?: string; arrivedAt?: string; nameOf?: (id: string) => string; show?: (pass: PassTimes) => boolean }) {
  const last = finalLeg(passes, dispatchedAt, arrivedAt);
  const lines = passLegs(passes, dispatchedAt).filter(({ pass }) => show(pass)).map(({ pass, index, held, waited }) => (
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
  return (
    <>
      {lines}
      {last && show(last.pass) && (
        <p className="text-xs font-semibold text-stone-700">{nameOf(last.pass.to)} took {formatDuration(last.seconds)} to the customer</p>
      )}
    </>
  );
}
