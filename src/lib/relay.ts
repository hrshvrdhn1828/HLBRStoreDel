// The relay up the building. Pure, with no imports; the same file in HLBRStoreCoord and HLBRStoreDel: keep them alike.
//
// An order starts with the executive covering the lowest floors. Each one carries it to the top of their own floors and
// hands it to the next, until it reaches the one covering the customer's floor.

/** employeeId -> the floors they cover. */
type Allotment = Record<string, string[]>;

const level = (floor: string) => (floor === 'Ground Floor' ? 0 : parseInt(floor, 10));
const lowest = (floors: string[]) => Math.min(...floors.map(level));
const highest = (floors: string[]) => floors.reduce((a, b) => (level(b) > level(a) ? b : a));

/** Everyone an order for `floor` goes through, from the bottom up. Empty if nobody covers that floor. */
export function relayChain(floor: string, allotment: Allotment): string[] {
  const ids = Object.keys(allotment)
    .filter((id) => allotment[id].length)
    .sort((a, b) => lowest(allotment[a]) - lowest(allotment[b]));
  const end = ids.findIndex((id) => allotment[id].includes(floor));
  return ids.slice(0, end + 1);
}

/**
 * Who `holder` hands the order to next, and on which floor (the top of the holder's own). Executives who aren't free are
 * skipped. Null when the holder is the one to deliver it, or isn't part of this order's relay.
 */
export function nextHandover(holder: string, floor: string, allotment: Allotment, isFree: (id: string) => boolean): { to: string; atFloor: string } | null {
  const chain = relayChain(floor, allotment);
  const at = chain.indexOf(holder);
  const to = at < 0 ? undefined : chain.slice(at + 1).find(isFree);
  return to ? { to, atFloor: highest(allotment[holder]) } : null;
}
