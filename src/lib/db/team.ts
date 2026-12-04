import { getAllotment } from '@/lib/db/floors';
import { getExecutiveRow } from '@/lib/db/availability';
import { lunchNote } from '@/lib/availability';

export interface Colleague {
  employeeId: string;
  name: string;
  floors: string[];
  /** Why they can't be given an order now. */
  lunch: string | null;
}

/** Names for these executives, wherever they are now: someone who carried an order may no longer be a colleague. */
export async function executiveNames(ids: string[]): Promise<Record<string, string>> {
  const rows = await Promise.all([...new Set(ids)].map((id) => getExecutiveRow(id).catch(() => undefined)));
  return Object.fromEntries(rows.flatMap((row) => (row?.name ? [[row.employeeId, row.name]] : [])));
}

/** The other delivery executives in the store's floor allotment, with their floors and whether they're at lunch. */
export async function listColleagues(storeId: string, me: string): Promise<Colleague[]> {
  const allotment = await getAllotment(storeId);
  const others = await Promise.all(
    Object.keys(allotment)
      .filter((id) => id !== me)
      .map(async (id) => {
        const row = await getExecutiveRow(id);
        // Removed accounts, and ones moved to another store, may still be in an old allotment.
        return row?.storeId === storeId ? { employeeId: id, name: row.name, floors: allotment[id], lunch: lunchNote(row) } : null;
      })
  );
  return others.filter((c) => c !== null).sort((a, b) => a.name.localeCompare(b.name));
}
