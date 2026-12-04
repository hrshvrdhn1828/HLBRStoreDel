import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import { mockStore } from '@/lib/db/mock-store';
import { computeDays } from '@/lib/incentive-rules/compute.mjs';
import { incentiveAfter } from '@/lib/incentive';
import type { IncentiveDay } from '@/types';

/** This executive's days in a month (YYYY-MM), as written by HLBRStoreAdmin's rider-incentives Lambda. */
export async function listIncentiveDays(employeeId: string, month: string): Promise<IncentiveDay[]> {
  if (DEV_MODE) {
    // Dev mode has no table or Lambda: the same rules run over the mock orders.
    const storeId = mockStore.getRider(employeeId)?.storeId ?? '';
    return computeDays(storeId, mockStore.listOrdersByStatus(storeId, ['delivered']), incentiveAfter())
      .filter((r) => r.employeeId === employeeId && r.date.startsWith(month))
      .sort((a, b) => a.date.localeCompare(b.date));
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
