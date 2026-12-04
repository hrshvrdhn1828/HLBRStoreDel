import type { ReactNode } from 'react';
import { formatDuration } from '@/lib/duration';
import { finalLeg, passLegs, type PassTimes } from '@/lib/passes';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });

/**
 * The whole run of an order that was passed between delivery executives, shown to each of them: how long each one had it,
 * when each handover was accepted (and how long that took after a floor photo), and the total from dispatch to arrival.
 * Nothing for an order that wasn't passed. Floor photos open only for the two executives in that handover.
 */
export default function PassLines({
  orderId,
  passes,
  dispatchedAt,
  arrivedAt,
  delivered,
  me,
  nameOf,
}: {
  orderId: string;
  passes?: PassTimes[];
  dispatchedAt?: string;
  arrivedAt?: string;
  delivered: boolean;
  me: string;
  nameOf: (id: string) => string;
}) {
  const legs = passLegs(passes, dispatchedAt);
  if (legs.length === 0) return null;
  const last = legs[legs.length - 1];
  const final = finalLeg(passes, dispatchedAt, arrivedAt);
  const total = dispatchedAt && arrivedAt ? Math.max(0, Math.round((Date.parse(arrivedAt) - Date.parse(dispatchedAt)) / 1000)) : undefined;

  /** One executive's stretch: who, how long, and from when to when. */
  const stretch = (id: string, took: string, span: ReactNode) => (
    <div className={`rounded-md px-2 py-1.5 ${id === me ? 'bg-fuchsia-50' : 'bg-stone-50'}`}>
      <p className="flex items-baseline justify-between gap-3 text-sm font-semibold text-stone-800">
        <span>{nameOf(id)}</span>
        <span className="whitespace-nowrap">{took}</span>
      </p>
      <p className="text-[11px] text-stone-500">{span}</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-fuchsia-300 bg-white p-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-fuchsia-800">Passed order: time breakdown</p>
      {legs.map(({ pass, index, held, waited }, i) => {
        const since = i === 0 ? dispatchedAt : legs[i - 1].pass.at;
        const waitedBefore = i === 0 ? undefined : legs[i - 1].waited;
        return (
          <div key={pass.at} className="flex flex-col gap-1.5">
            {stretch(
              pass.from,
              held === undefined ? '—' : formatDuration(held),
              <>
                {i === 0 ? 'Dispatched' : 'From'} {since ? time(since) : '—'} → passed on {time(pass.at)}
                {waitedBefore !== undefined && ` · includes ${formatDuration(waitedBefore)} before accepting`}
              </>,
            )}
            <p className="pl-2 text-xs text-amber-800">
              ↓ {nameOf(pass.from)} → {nameOf(pass.to)}:{' '}
              {waited === undefined ? (
                <b>accepted at {time(pass.at)}</b>
              ) : (
                <>
                  on the floor at {time(pass.at)}, <b>accepted at {time(pass.acceptedAt!)} ({formatDuration(waited)} later)</b>
                </>
              )}
              {pass.photoKey && (pass.from === me || pass.to === me) && (
                <a href={`/api/orders/${orderId}/handover-photo?pass=${index}`} target="_blank" rel="noopener noreferrer" className="ml-2 font-semibold underline">
                  Floor photo
                </a>
              )}
            </p>
          </div>
        );
      })}
      {stretch(
        last.pass.to,
        final ? formatDuration(final.seconds) : delivered ? '—' : 'carrying now',
        <>
          From {time(last.pass.at)} → {arrivedAt ? `arrived ${time(arrivedAt)}` : delivered ? 'no arrival photo, so not timed' : 'not arrived yet'}
          {last.waited !== undefined && ` · includes ${formatDuration(last.waited)} before accepting`}
        </>,
      )}
      {total !== undefined && (
        <p className="flex items-baseline justify-between gap-3 rounded-md bg-fuchsia-700 px-2 py-2 text-base font-bold text-white">
          <span>Total delivery time</span>
          <span className="whitespace-nowrap">{formatDuration(total)}</span>
        </p>
      )}
    </div>
  );
}
