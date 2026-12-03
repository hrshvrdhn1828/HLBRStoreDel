import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';

/** The floors the store manager has allotted to this executive (`floorAllotment` on the store's row). */
export async function getMyFloors(storeId: string, employeeId: string): Promise<string[]> {
  if (DEV_MODE) return employeeId === 'HLBR-STORE-DEL-1' ? ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor'] : ['6th Floor', '7th Floor', '8th Floor', '9th Floor', '10th Floor'];
  try {
    const res = await ddb.send(new GetCommand({ TableName: TABLES.STORES, Key: { storeId }, ProjectionExpression: 'floorAllotment' }));
    return (res.Item?.floorAllotment?.[employeeId] as string[]) ?? [];
  } catch (err) {
    // The delivery list matters more than this note, so a missing permission or table only hides it.
    console.error('Reading the floor allotment failed', err);
    return [];
  }
}
