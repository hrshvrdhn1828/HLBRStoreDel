// The delivery incentive for the screens. The rules in incentive-rules/ are an exact copy of HLBRStoreAdmin's
// lambda/rider-incentives/compute.mjs, which works out what is actually paid: change them together.
import { afterFrom, computeDays, istDate, SLABS } from '@/lib/incentive-rules/compute.mjs';
import type { RiderOrder } from '@/types';

export { SLABS };

/** The incentive starts after this many deliveries in a day. Set INCENTIVE_AFTER_DELIVERIES the same here and on the Lambda. */
export const incentiveAfter = () => afterFrom(process.env.INCENTIVE_AFTER_DELIVERIES);

/** A Delivery Substitute has no minimum: their incentive starts from the first delivery of the day. */
export const incentiveAfterFor = (rider: { substitute?: boolean }) => (rider.substitute ? 0 : incentiveAfter());

export const slabIndex = (averageSeconds: number) => SLABS.findIndex((s) => averageSeconds <= s.upToSeconds);

export interface TodayRun {
  deliveries: number;
  averageSeconds: number | null;
  /** What today pays as it stands: 0 until the incentive has started. */
  amount: number;
}

/** Where the orders to work out today from must start: two days back, as an order may be delivered after its own day. */
export const todaysOrdersSince = () => new Date(Date.parse(`${istDate(Date.now())}T00:00:00+05:30`) - 2 * 24 * 60 * 60 * 1000).toISOString();

/** This executive's day so far, worked out now from the delivered orders (the stored figures lag by up to 15 minutes). */
export function todayRun(storeId: string, employeeId: string, delivered: RiderOrder[], after: number): TodayRun {
  const today = istDate(Date.now());
  const row = computeDays(storeId, delivered, after).find((r) => r.employeeId === employeeId && r.date === today);
  return { deliveries: row?.deliveries ?? 0, averageSeconds: row?.averageSeconds ?? null, amount: row?.amount ?? 0 };
}
