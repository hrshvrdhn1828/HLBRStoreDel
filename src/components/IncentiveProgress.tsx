import { formatDuration } from '@/lib/duration';
import { SLABS, slabIndex, type TodayRun } from '@/lib/incentive';

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
/** Up to this many steps are drawn one by one; beyond it, one continuous bar. */
const MAX_STEPS = 12;

/** The slab today's average falls in: by the amount once earning (worked out from the exact average), else by the average. */
export function todaySlab({ averageSeconds, amount }: TodayRun): number {
  if (averageSeconds === null) return -1;
  return amount > 0 ? SLABS.findIndex((s) => s.amount === amount) : slabIndex(averageSeconds);
}

/** Today's deliveries as a progress bar towards where the incentive starts, and what the day pays once it has. */
export default function IncentiveProgress({ run, after }: { run: TodayRun; after: number }) {
  const { deliveries, averageSeconds, amount } = run;
  const starts = after + 1;
  const earning = deliveries > after;
  const left = after - deliveries;
  const mine = todaySlab(run);
  const done = Math.min(deliveries, starts);

  return (
    <section aria-labelledby="progress-title" className={`flex flex-col gap-2 rounded-xl border-2 p-3 ${earning ? 'border-green-600 bg-green-50' : 'border-fuchsia-700 bg-white'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="progress-title" className="text-base font-bold text-stone-900">Today&apos;s incentive</h2>
        <p className="whitespace-nowrap text-sm font-bold text-stone-900">
          {deliveries} {deliveries === 1 ? 'delivery' : 'deliveries'}
        </p>
      </div>

      <div role="progressbar" aria-label="Deliveries until the incentive starts" aria-valuemin={0} aria-valuemax={starts} aria-valuenow={done} className="flex gap-1">
        {starts <= MAX_STEPS ? (
          Array.from({ length: starts }, (_, i) => {
            const filled = i < deliveries;
            const gate = i === after;
            return (
              <span
                key={i}
                className={`flex h-7 flex-1 items-center justify-center rounded-md text-xs font-extrabold ${
                  filled ? (gate ? 'bg-green-600 text-white' : 'bg-fuchsia-700 text-white') : gate ? 'border-2 border-dashed border-green-600 text-green-700' : 'bg-stone-200 text-stone-500'
                }`}
              >
                {gate ? '₹' : filled ? '✓' : i + 1}
              </span>
            );
          })
        ) : (
          <span className="h-4 w-full overflow-hidden rounded-full bg-stone-200">
            <span className={`block h-full rounded-full ${earning ? 'bg-green-600' : 'bg-fuchsia-700'}`} style={{ width: `${(done / starts) * 100}%` }} />
          </span>
        )}
      </div>

      <p className="text-sm font-semibold text-stone-800">
        {earning ? (
          <>🎉 Incentive started! Today pays <b>₹{amount}</b> as it stands.</>
        ) : left === 0 ? (
          <>{after > 0 ? `${after} done! ` : ''}Your next delivery starts your incentive.</>
        ) : (
          <><b>{left} more</b> to reach {after}. Your incentive starts from your <b>{ordinal(starts)}</b> delivery.</>
        )}
      </p>
      {averageSeconds !== null && mine >= 0 && (
        <p className="text-xs text-stone-700">
          Average so far: <b>{formatDuration(averageSeconds)}</b>
          {!earning && <> (that pays ₹{SLABS[mine].amount} once started)</>}.
          {mine > 0 && <> Reach <b>{clock(SLABS[mine - 1].upToSeconds)}</b> or less for <b>₹{SLABS[mine - 1].amount}</b>.</>}
        </p>
      )}
      <p className="text-[11px] text-stone-500">
        Every delivery today counts in your average{after > 0 ? `, including the first ${after}` : ''}.
      </p>
    </section>
  );
}
