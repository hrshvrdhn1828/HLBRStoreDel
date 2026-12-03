// Lunch breaks of delivery executives. Pure; the same file in HLBRStoreCoord and HLBRStoreDel: keep the copies alike.

/** The lunch fields on an executive's row. IAM lets the apps write only these there: keep the policy's list in step. */
export const LUNCH_FIELDS = ['lunchSince', 'plannedDate', 'plannedFrom', 'plannedTo', 'plannedBy', 'assignSeq'] as const;

/** The lunch side of one executive's row in the executives table. */
export interface Availability {
  storeId: string;
  employeeId: string;
  /** Set when the executive starts their lunch, which they can only do inside the manager's time; it ends with it. */
  lunchSince?: string;
  /** A lunch the store manager set for one day (India time), as "HH:MM". */
  plannedDate?: string;
  plannedFrom?: string;
  plannedTo?: string;
  plannedBy?: string;
  /** Goes up with every order given to them, so a lunch can't start while one is being assigned. */
  assignSeq?: number;
}

const timeZone = 'Asia/Kolkata';
export const istDate = (at: Date) => at.toLocaleDateString('en-CA', { timeZone });
export const istTime = (at: Date) => at.toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const istDayStart = (at: Date) => new Date(`${istDate(at)}T00:00:00+05:30`).toISOString();

/** Today's lunch as set by the manager, if any. */
export function plannedToday(a: Availability | undefined, now = new Date()): { from: string; to: string } | null {
  return a?.plannedDate === istDate(now) && a.plannedFrom && a.plannedTo ? { from: a.plannedFrom, to: a.plannedTo } : null;
}

/** Why they can't be given an order now ("at lunch until 14:00"), or null if they can: true all through the manager's time. */
export function lunchNote(a: Availability | undefined, now = new Date()): string | null {
  const planned = plannedToday(a, now);
  const time = istTime(now);
  return planned && time >= planned.from && time < planned.to ? `at lunch until ${planned.to}` : null;
}

/** Whether they have started the lunch that is running now. */
export function startedLunch(a: Availability | undefined, now = new Date()): boolean {
  if (!a?.lunchSince || !lunchNote(a, now)) return false;
  return a.lunchSince >= new Date(`${a.plannedDate}T${a.plannedFrom}:00+05:30`).toISOString();
}

/** The DynamoDB condition "not on a started lunch", for the transaction that gives someone an order. */
export const notOnStartedLunch = (now = new Date()) => ({
  condition: 'attribute_not_exists(lunchSince) OR lunchSince < :dayStart OR attribute_not_exists(plannedTo) OR plannedTo <= :time OR plannedDate < :today',
  values: { ':dayStart': istDayStart(now), ':time': istTime(now), ':today': istDate(now) },
});

export const isTimeRange = (from: unknown, to: unknown): boolean =>
  [from, to].every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) && (from as string) < (to as string);
