// Which orders a screen needs, by India's calendar day, so no screen reads the store's whole order history. Pure, so it
// can be tested. The limits are the same as HLBRStoreCoord's lib/orderDays.ts.

/** How far back the screens look for orders that are still being worked on. */
export const LOOKBACK_DAYS = 14;
/** The longest interval Previous deliveries reads at once. */
export const MAX_RANGE_DAYS = 31;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The date in India, as YYYY-MM-DD. */
export const indiaDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
/** The first and last moments of an India day, as the UTC text orders are stamped with. */
export const dayStart = (day: string) => new Date(`${day}T00:00:00.000+05:30`).toISOString();
export const dayEnd = (day: string) => new Date(`${day}T23:59:59.999+05:30`).toISOString();
/** The start of the India day `days` before the one `now` is in. */
export const daysBack = (days: number, now = new Date()) => new Date(Date.parse(dayStart(indiaDay(now))) - days * DAY_MS).toISOString();

/** Whether an order was delivered today: by when the executive arrived, or when it was placed if that isn't known. */
export const deliveredToday = (order: { createdAt: string; arrivedAt?: string }, now = new Date()) =>
  (order.arrivedAt ?? order.createdAt) >= dayStart(indiaDay(now));

/** The interval asked for on Previous deliveries, or why it can't be read. */
export function readRange(from: unknown, to: unknown): { from: string; to: string } | { error: string } {
  const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
  if (!isDay(from) || !isDay(to)) return { error: 'Choose both dates.' };
  if (from > to) return { error: 'The “From” date is after the “To” date.' };
  if ((Date.parse(to) - Date.parse(from)) / DAY_MS + 1 > MAX_RANGE_DAYS) return { error: `Choose at most ${MAX_RANGE_DAYS} days at a time.` };
  return { from, to };
}
