import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import { getExecutiveRow } from '@/lib/db/availability';
import { standIn } from '@/lib/availability';

const LOWER = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor'];
const UPPER = ['6th Floor', '7th Floor', '8th Floor', '9th Floor', '10th Floor'];

/**
 * Who covers which floors today (employeeId -> floors): the store manager's allotment (`floorAllotment` on the store's
 * row), with a substitute in the place of anyone on leave.
 */
export async function getAllotment(storeId: string): Promise<Record<string, string[]>> {
  const saved = await savedAllotment(storeId);
  const rows = await Promise.all(Object.keys(saved).map(async (id) => [id, await getExecutiveRow(id).catch(() => undefined)] as const));
  return standIn(saved, Object.fromEntries(rows));
}

async function savedAllotment(storeId: string): Promise<Record<string, string[]>> {
  if (DEV_MODE) return { 'HLBR-STORE-DEL-1': LOWER, 'HLBR-STORE-DEL-2': UPPER };
  try {
    const res = await ddb.send(new GetCommand({ TableName: TABLES.STORES, Key: { storeId }, ProjectionExpression: 'floorAllotment' }));
    return (res.Item?.floorAllotment as Record<string, string[]>) ?? {};
  } catch (err) {
    // The delivery list matters more than this, so a missing permission or table only hides it.
    console.error('Reading the floor allotment failed', err);
    return {};
  }
}
