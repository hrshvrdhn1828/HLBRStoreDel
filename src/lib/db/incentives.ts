import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import type { IncentiveDay } from '@/types';

/** This executive's days in a month (YYYY-MM), as written by HLBRStoreAdmin's rider-incentives Lambda. */
export async function listIncentiveDays(employeeId: string, month: string): Promise<IncentiveDay[]> {
  if (DEV_MODE) {
    // Dev mode has no table or Lambda: one sample day.
    return month === istToday().slice(0, 7) ? [{ employeeId, date: istToday(), deliveries: 22, removed: 0, averageSeconds: 263.4, amount: 110 }] : [];
  }
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLES.INCENTIVES,
      KeyConditionExpression: 'employeeId = :e AND begins_with(#d, :m)',
      ExpressionAttributeNames: { '#d': 'date' },
      ExpressionAttributeValues: { ':e': employeeId, ':m': month },
    })
  );
  return (res.Items as IncentiveDay[]) ?? [];
}

export const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
