import { SLABS } from '@/lib/incentive';
import { clock } from '@/components/IncentiveProgress';

const MOST = Math.max(...SLABS.map((s) => s.amount));

/** The average times of a slab, e.g. "4:00 – 4:30" (over the first, up to and including the second). */
function range(i: number): string {
  if (i === 0) return `Up to ${clock(SLABS[0].upToSeconds)}`;
  const from = clock(SLABS[i - 1].upToSeconds);
  return Number.isFinite(SLABS[i].upToSeconds) ? `${from} – ${clock(SLABS[i].upToSeconds)}` : `Over ${from}`;
}

/** The rate chart: what a day's average delivery time earns, with today's average marked on it. */
export default function IncentiveChart({ mine, after }: { mine: number; after: number }) {
  return (
    <section aria-labelledby="rate-chart-title" className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-3">
      <div>
        <h2 id="rate-chart-title" className="text-base font-bold text-stone-900">Incentive chart</h2>
        <p className="text-xs text-stone-500">What your day&apos;s average delivery time earns. The faster the average, the more you earn.</p>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] text-stone-500">
            <th className="whitespace-nowrap pb-1 pr-2 font-semibold">Average time (min:sec)</th>
            <th className="pb-1 text-right font-semibold" colSpan={2}>You earn in the day</th>
          </tr>
        </thead>
        <tbody>
          {SLABS.map((slab, i) => {
            const on = i === mine;
            return (
              <tr key={slab.amount} aria-current={on || undefined} className={`border-t border-stone-100 ${on ? 'bg-fuchsia-50' : ''}`}>
                <th scope="row" className={`w-32 whitespace-nowrap py-1.5 pl-1 pr-2 text-left tabular-nums ${on ? 'font-extrabold text-stone-900' : 'font-medium text-stone-700'}`}>
                  {range(i)}
                  {on && <span className="block text-[11px] font-semibold text-fuchsia-800">◀ Today</span>}
                </th>
                <td className="py-1.5">
                  <span aria-hidden className={`block h-4 rounded-r ${on ? 'bg-fuchsia-700' : 'bg-fuchsia-300'}`} style={{ width: `${(slab.amount / MOST) * 100}%` }} />
                </td>
                <td className="w-14 py-1.5 pl-2 pr-1 text-right font-bold tabular-nums text-stone-900">₹{slab.amount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-stone-500">
        {after === 0 ? 'The incentive starts from your first delivery of the day.' : `The incentive starts after ${after} deliveries in a day.`} A time exactly on a limit earns the higher amount.
      </p>
    </section>
  );
}
