// The delivery incentive rules. Pure: orders in, daily rows out.
//
// A delivery's time runs from dispatch to the arrival photo. When an order is passed between delivery boys, each of them
// is credited their own leg (from taking it to passing it on, or to arrival). A delivery boy carrying several orders at
// once has each later one timed from when they finished the previous one.

const IST = 'Asia/Kolkata';

/**
 * A day's incentive starts only after this many deliveries: with 5, from the 6th. Every delivery of the day, the first
 * ones included, counts in the average. Overridden by the environment variable INCENTIVE_AFTER_DELIVERIES.
 */
export const DEFAULT_AFTER = 5;

/** The first India date of that rule. Days before it keep the earlier one (20 deliveries to earn), so a re-run never changes them. */
export const RULE_FROM = '2026-12-04';
const EARLIER_AFTER = 19;

/** How many deliveries a day's incentive starts after, on that date (YYYY-MM-DD). */
export const afterOn = (date, after = DEFAULT_AFTER) => (date < RULE_FROM ? EARLIER_AFTER : after);

/** The environment variable's value as a whole number of deliveries; the default if it is unset or not one. */
export function afterFrom(value) {
  const n = Number(value);
  return String(value ?? '').trim() !== '' && Number.isInteger(n) && n >= 0 ? n : DEFAULT_AFTER;
}

/** Amount for a day's average: the first slab whose limit (seconds, inclusive) the average doesn't exceed. */
export const SLABS = [
  { upToSeconds: 240, amount: 125 },
  { upToSeconds: 270, amount: 110 },
  { upToSeconds: 300, amount: 90 },
  { upToSeconds: 330, amount: 80 },
  { upToSeconds: 480, amount: 50 },
  { upToSeconds: 600, amount: 30 },
  { upToSeconds: Infinity, amount: 10 },
];

/** YYYY-MM-DD in India time. */
export const istDate = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: IST });

export function amountFor(deliveries, averageSeconds, after = DEFAULT_AFTER) {
  if (deliveries <= after || averageSeconds === null) return 0;
  return SLABS.find((s) => averageSeconds <= s.upToSeconds).amount;
}

/**
 * The trip of an order that counts, or null. A problem at the door counts as a delivery by the first visit: once an order
 * has been sent out again with a replacement, its `firstVisit` is counted and the second trip is not.
 */
export function visitOf(order) {
  if (order.fulfillmentType === 'pickup') return null;
  const visit = order.firstVisit ?? (order.status === 'delivered' || order.issue?.atDoor ? order : null);
  if (!visit?.dispatchedAt || !visit.arrivedAt) return null;
  const { dispatchedAt, arrivedAt, arrivedBy, assignedTo, photoComplaint } = visit;
  return { ...order, dispatchedAt, arrivedAt, arrivedBy, assignedTo, photoComplaint };
}

/** The stretches of one delivered order, one per delivery boy who carried it. */
export function legsOf(order) {
  const start = Date.parse(order.dispatchedAt);
  const end = Date.parse(order.arrivedAt);
  // Only the passes of this trip: an order sent out again keeps its earlier history.
  const passes = (order.passes ?? [])
    .filter((p) => Date.parse(p.at) >= start && Date.parse(p.at) <= end)
    .sort((a, b) => a.at.localeCompare(b.at));
  const finalRider = order.arrivedBy ?? passes.at(-1)?.to ?? order.assignedTo;
  const riders = [...passes.map((p) => p.from), finalRider];
  const times = [start, ...passes.map((p) => Date.parse(p.at)), end];
  return riders
    .map((employeeId, i) => ({
      employeeId,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      floor: order.floor,
      start: times[i],
      end: times[i + 1],
      passed: i < riders.length - 1,
      // An upheld photo complaint is against whoever took the photo: it still counts as a delivery, but not in the average.
      removed: i === riders.length - 1 && order.photoComplaint?.status === 'removed',
    }))
    .filter((leg) => leg.employeeId);
}

const round1 = (n) => Math.round(n * 10) / 10;
const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/**
 * One row per delivery boy per India date (the date the leg ended), and one per date for the store as a whole
 * (employeeId "STORE#<storeId>": the average time customers waited, dispatch to arrival). The IDs in `immediate` have
 * no minimum number of deliveries.
 */
export function computeDays(storeId, orders, after = DEFAULT_AFTER, immediate = new Set()) {
  const timed = orders.map(visitOf).filter(Boolean);

  const byRider = new Map();
  for (const leg of timed.flatMap(legsOf)) byRider.set(leg.employeeId, [...(byRider.get(leg.employeeId) ?? []), leg]);

  const rows = [];
  for (const [employeeId, legs] of byRider) {
    legs.sort((a, b) => a.end - b.end || a.start - b.start);
    const days = new Map();
    let freeAt = 0; // when this delivery boy finished their previous leg
    for (const leg of legs) {
      const seconds = (leg.end - Math.max(leg.start, freeAt)) / 1000;
      freeAt = leg.end;
      const date = istDate(leg.end);
      days.set(date, [...(days.get(date) ?? []), { ...leg, seconds }]);
    }
    for (const [date, list] of days) {
      const counted = list.filter((l) => !l.removed);
      const average = mean(counted.map((l) => l.seconds));
      rows.push({
        employeeId,
        date,
        storeId,
        deliveries: list.length,
        removed: list.length - counted.length,
        averageSeconds: average === null ? null : round1(average),
        // The slab is chosen from the exact average, not the rounded one shown.
        // Delivery Substitutes (`immediate`) earn from their first delivery.
        amount: amountFor(list.length, average, immediate.has(employeeId) ? 0 : afterOn(date, after)),
        legs: list.map((l) => ({
          orderId: l.orderId,
          orderNumber: l.orderNumber,
          floor: l.floor,
          seconds: round1(l.seconds),
          ...(l.passed ? { passed: true } : {}),
          ...(l.removed ? { removed: true } : {}),
        })),
      });
    }
  }

  const storeDays = new Map();
  for (const order of timed) {
    const date = istDate(order.arrivedAt);
    storeDays.set(date, [...(storeDays.get(date) ?? []), order]);
  }
  for (const [date, list] of storeDays) {
    const counted = list.filter((o) => o.photoComplaint?.status !== 'removed');
    const average = mean(counted.map((o) => (Date.parse(o.arrivedAt) - Date.parse(o.dispatchedAt)) / 1000));
    rows.push({
      employeeId: `STORE#${storeId}`,
      date,
      storeId,
      deliveries: list.length,
      removed: list.length - counted.length,
      averageSeconds: average === null ? null : round1(average),
    });
  }
  return rows;
}
