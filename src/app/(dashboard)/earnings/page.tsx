import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentRider } from '@/lib/auth/rider';
import { istToday, listIncentiveDays } from '@/lib/db/incentives';
import { listDeliveredSince, listOrdersByStatus } from '@/lib/db/orders';
import { dayEnd, dayStart } from '@/lib/orderDays';
import { formatDuration } from '@/lib/duration';
import IncentiveChart from '@/components/IncentiveChart';
import IncentiveProgress, { todaySlab } from '@/components/IncentiveProgress';
import { incentiveAfterFor, todayRun, todaysOrdersSince } from '@/lib/incentive';
import { istDate, RULE_FROM } from '@/lib/incentive-rules/compute.mjs';

export const dynamic = 'force-dynamic';

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });

/** The delivery boy's incentive, day by day for a month, and the month's total (added to the salary at month end). */
export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const rider = await getCurrentRider();
  if (!rider) redirect('/login');
  const today = istToday();
  const asked = (await searchParams).month;
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);

  const after = incentiveAfterFor(rider);
  // Only the month on screen, with two days before it: an order can be delivered after the day it was placed.
  const monthSince = new Date(Date.parse(dayStart(`${month}-01`)) - 2 * 24 * 60 * 60 * 1000).toISOString();
  const monthLast = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const [days, delivered, todays] = await Promise.all([
    listIncentiveDays(rider.employeeId, month, after).catch((err) => {
      console.error('Reading incentives failed', err);
      return null;
    }),
    listOrdersByStatus(rider.storeId, ['delivered'], monthSince, dayEnd(`${month}-${monthLast}`)),
    listDeliveredSince(rider.storeId, todaysOrdersSince()),
  ]);
  const complaints = delivered.filter((o) => o.arrivedBy === rider.employeeId && o.photoComplaint && o.arrivedAt && istDate(o.arrivedAt).slice(0, 7) === month);
  const run = todayRun(rider.storeId, rider.employeeId, todays, after);
  const current = month === today.slice(0, 7);
  const total = days?.reduce((sum, d) => sum + (d.amount ?? 0), 0) ?? 0;
  const byDate = new Map(days?.map((d) => [d.date, d]));
  const last = month === today.slice(0, 7) ? Number(today.slice(8)) : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const dates = Array.from({ length: last }, (_, i) => `${month}-${String(last - i).padStart(2, '0')}`);
  const title = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Link href={`/earnings?month=${shiftMonth(month, -1)}`} className="whitespace-nowrap rounded-md border border-stone-200 px-3 py-1 text-sm">← Previous</Link>
        <h1 className="text-lg font-bold text-stone-800">{title}</h1>
        {month < today.slice(0, 7) ? (
          <Link href={`/earnings?month=${shiftMonth(month, 1)}`} className="whitespace-nowrap rounded-md border border-stone-200 px-3 py-1 text-sm">Next →</Link>
        ) : (
          <span className="w-20" />
        )}
      </div>

      {current && <IncentiveProgress run={run} after={after} />}

      {days === null ? (
        <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Your incentives can&apos;t be read right now. Try again later.</p>
      ) : (
        <div className="rounded-xl bg-fuchsia-700 p-4 text-center text-white">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Month total, added to your salary at month end</p>
          <p className="text-3xl font-extrabold">₹{total}</p>
        </div>
      )}

      <IncentiveChart mine={current ? todaySlab(run) : -1} after={after} />

      {days !== null && (
        <>
          <p className="text-xs text-stone-500">{after === 0 ? 'An amount is earned on every day with a delivery.' : `From ${dayLabel(RULE_FROM)}, an amount is earned on days with more than ${after} deliveries; earlier days needed 20.`} The figures below update about every 15 minutes.</p>
          <table className="w-full rounded-xl border border-stone-100 bg-white text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="p-2">Day</th>
                <th className="p-2 text-right">Deliveries</th>
                <th className="p-2 text-right">Average</th>
                <th className="p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {dates.map((date) => {
                const d = byDate.get(date);
                return (
                  <tr key={date} className={`border-t border-stone-100 ${d ? 'text-stone-800' : 'text-stone-400'}`}>
                    <td className="p-2">{dayLabel(date)}</td>
                    <td className="p-2 text-right">
                      {d?.deliveries ?? 0}
                      {d?.removed ? <span className="block text-[11px] text-red-600">{d.removed} not in average</span> : null}
                    </td>
                    <td className="p-2 text-right">{d?.averageSeconds != null ? formatDuration(d.averageSeconds) : '–'}</td>
                    <td className="p-2 text-right font-bold">₹{d?.amount ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {complaints.length > 0 && (
        <section className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <h2 className="text-sm font-bold text-red-700">Photo complaints</h2>
          {complaints.map((o) => (
            <p key={o.orderId} className="text-xs text-stone-700">
              #{o.orderNumber}: {o.photoComplaint!.reason} —{' '}
              {o.photoComplaint!.status === 'open' ? 'under review' : o.photoComplaint!.status === 'removed' ? 'upheld, left out of your average' : 'rejected'}
              {o.photoComplaint!.reviewNote ? ` (${o.photoComplaint!.reviewNote})` : ''}{' '}
              <a href={`/api/orders/${o.orderId}/arrival-photo`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">View photo</a>
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
