// Goods going back to the store after a report from the door, down the executives who brought them up. HLBRStore opens
// the return, this app moves it down, HLBRStoreCoord marks it received. Pure, so it can be tested.
import type { Order, ParcelReturn } from '@/types';

export const pendingReturn = (order: Pick<Order, 'parcelReturn'>) => (order.parcelReturn && !order.parcelReturn.received ? order.parcelReturn : undefined);

/** Who takes the goods next: whoever the holder is already waiting for, else the nearest one below who is free. Nobody: the store. */
export const receiverOf = (r: ParcelReturn, free: (employeeId: string) => boolean) => r.reached?.to ?? r.via.find(free);

const level = (floor: string) => (floor === 'Ground Floor' ? 0 : parseInt(floor, 10));

/** Where the two meet, as on the way up: the highest floor of the one taking over. */
export const meetingFloor = (floors: string[] | undefined) => (floors?.length ? floors.reduce((a, b) => (level(b) > level(a) ? b : a)) : undefined);

export const markReached = (r: ParcelReturn, to: string, at: string, photoKey: string): ParcelReturn => ({ ...r, reached: { to, at, photoKey }, rev: r.rev + 1 });

/** The next executive takes the goods, timed by the giver's floor photo if there is one. Null if they aren't next. */
export function takeOver(r: ParcelReturn, me: string, now: string, free: (employeeId: string) => boolean): ParcelReturn | null {
  if (receiverOf(r, free) !== me) return null;
  const { reached, ...rest } = r;
  const leg = { from: r.holder, to: me, at: reached?.at ?? now, acceptedAt: now, ...(reached ? { photoKey: reached.photoKey } : {}) };
  return { ...rest, holder: me, via: r.via.slice(r.via.indexOf(me) + 1), legs: [...r.legs, leg], rev: r.rev + 1 };
}
