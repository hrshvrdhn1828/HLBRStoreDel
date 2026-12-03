// How long each leg of a passed order took. Pure; the same file in HLBRStoreCoord, HLBRStoreDel and HLBRStoreAdmin.

export interface PassTimes {
  from: string;
  to: string;
  /** When the time moved from one executive to the other: the floor photo if one was taken, else the acceptance. */
  at: string;
  /** Set when the giver took a floor photo: when the other accepted. */
  acceptedAt?: string;
  photoKey?: string;
}

const seconds = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));

/**
 * Per pass: how long the giver had the order (since dispatch or the pass before), and, with a floor photo, how long the
 * other took to accept after the giver got there. Passes from an earlier trip of the order are left out.
 */
export function passLegs<P extends PassTimes>(passes: P[] | undefined, dispatchedAt: string | undefined) {
  let since = dispatchedAt;
  return (passes ?? [])
    .map((pass, index) => ({ pass, index }))
    .filter(({ pass }) => !dispatchedAt || pass.at >= dispatchedAt)
    .map(({ pass, index }) => {
      const held = since ? seconds(since, pass.at) : undefined;
      since = pass.at;
      return { pass, index, held, waited: pass.acceptedAt ? seconds(pass.at, pass.acceptedAt) : undefined };
    });
}

/** After the passes: who took the order to the customer, and how long from receiving it to the arrival photo. */
export function finalLeg(passes: PassTimes[] | undefined, dispatchedAt: string | undefined, arrivedAt: string | undefined) {
  const last = passLegs(passes, dispatchedAt).at(-1)?.pass;
  return last && arrivedAt && arrivedAt >= last.at ? { pass: last, seconds: seconds(last.at, arrivedAt) } : undefined;
}
