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
  /** A Delivery Substitute, and the leave they are covering. Only HLBRStoreAdmin writes these and the three below. */
  substitute?: boolean;
  coverFor?: string;
  coverFrom?: string;
  coverTo?: string;
  /** A delivery executive on leave, and the substitute in their place. India dates, both included. */
  leaveFrom?: string;
  leaveTo?: string;
  coveredBy?: string;
  /** When they switched themselves on in HLBRStoreDel; gone when they switch off. Counts for that day only. */
  onDutySince?: string;
  /** Worked out when read, never stored: not switched on, while DUTY_CHECK is on. */
  offDuty?: boolean;
}

/** The fields above, as read from a row (never written by these apps, so IAM's write list stays LUNCH_FIELDS). */
export const COVER_FIELDS = ['substitute', 'coverFor', 'coverFrom', 'coverTo', 'leaveFrom', 'leaveTo', 'coveredBy', 'onDutySince'] as const;

const timeZone = 'Asia/Kolkata';
export const istDate = (at: Date) => at.toLocaleDateString('en-CA', { timeZone });
export const istTime = (at: Date) => at.toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const istDayStart = (at: Date) => new Date(`${istDate(at)}T00:00:00+05:30`).toISOString();

type Cover = Partial<Pick<Availability, (typeof COVER_FIELDS)[number]>>;

const within = (from: string | undefined, to: string | undefined, today: string) => Boolean(from && to && today >= from && today <= to);

/** Regular executives always work; a substitute only on the days they are covering someone. */
export const isWorking = (row: Cover | undefined, now = new Date()) => !row?.substitute || within(row.coverFrom, row.coverTo, istDate(now));

export const onLeave = (row: Cover | undefined, now = new Date()) => within(row?.leaveFrom, row?.leaveTo, istDate(now));

/** The floor allotment as it works today: a substitute has the floors of whoever they are covering. */
export function standIn(allotment: Record<string, string[]>, rows: Record<string, Cover | undefined>, now = new Date()): Record<string, string[]> {
  const out = { ...allotment };
  for (const [id, floors] of Object.entries(allotment)) {
    const by = rows[id]?.coveredBy;
    if (!by || !onLeave(rows[id], now)) continue;
    delete out[id];
    out[by] = [...(out[by] ?? []), ...floors];
  }
  return out;
}

/** Back to how it is saved: floors given to a substitute belong to the executive they are covering. */
export function toRegular(allotment: Record<string, string[]>, rows: Record<string, Cover | undefined>, now = new Date()): Record<string, string[]> {
  const out = { ...allotment };
  for (const [id, floors] of Object.entries(allotment)) {
    const boy = rows[id]?.substitute && isWorking(rows[id], now) ? rows[id]?.coverFor : undefined;
    if (!boy) continue;
    delete out[id];
    out[boy] = [...(out[boy] ?? []), ...floors];
  }
  return out;
}

/** Today's lunch as set by the manager, if any. */
export function plannedToday(a: Availability | undefined, now = new Date()): { from: string; to: string } | null {
  return a?.plannedDate === istDate(now) && a.plannedFrom && a.plannedTo ? { from: a.plannedFrom, to: a.plannedTo } : null;
}

/**
 * Whether they are switched on: since today (India), and since the store manager last switched the Live Terminal off
 * (`terminalOffAt` on the store's row), which switches everyone off.
 */
export function isOnDuty(a: Pick<Availability, 'onDutySince'> | undefined, terminalOffAt?: string, now = new Date()): boolean {
  const since = a?.onDutySince;
  return Boolean(since && istDate(new Date(since)) === istDate(now) && !(terminalOffAt && since <= terminalOffAt));
}

/** Whether the manager's lunch time for today is running. */
export function atLunchTime(a: Availability | undefined, now = new Date()): boolean {
  const planned = plannedToday(a, now);
  const time = istTime(now);
  return Boolean(planned && time >= planned.from && time < planned.to);
}

/** Why they can't be given an order now ("at lunch until 14:00"), or null if they can. */
export function lunchNote(a: Availability | undefined, now = new Date()): string | null {
  if (onLeave(a, now)) return `on leave until ${new Date(`${a!.leaveTo}T00:00:00+05:30`).toLocaleDateString('en-IN', { timeZone, day: 'numeric', month: 'short' })}`;
  if (a?.offDuty) return 'off duty';
  return atLunchTime(a, now) ? `at lunch until ${a!.plannedTo}` : null;
}

/** Whether they have started the lunch that is running now. */
export function startedLunch(a: Availability | undefined, now = new Date()): boolean {
  if (!a?.lunchSince || onLeave(a, now) || !atLunchTime(a, now)) return false;
  return a.lunchSince >= new Date(`${a.plannedDate}T${a.plannedFrom}:00+05:30`).toISOString();
}

/** The DynamoDB condition "not on a started lunch", for the transaction that gives someone an order. */
export const notOnStartedLunch = (now = new Date()) => ({
  condition: 'attribute_not_exists(lunchSince) OR lunchSince < :dayStart OR attribute_not_exists(plannedTo) OR plannedTo <= :time OR plannedDate < :today',
  values: { ':dayStart': istDayStart(now), ':time': istTime(now), ':today': istDate(now) },
});

export const isTimeRange = (from: unknown, to: unknown): boolean =>
  [from, to].every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) && (from as string) < (to as string);
