import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';

/** When the store manager last switched the Live Terminal off, which switched everyone off. */
export async function getTerminalOffAt(storeId: string): Promise<string | undefined> {
  if (DEV_MODE) return undefined;
  try {
    const res = await ddb.send(new GetCommand({ TableName: TABLES.STORES, Key: { storeId }, ProjectionExpression: 'terminalOffAt', ConsistentRead: true }));
    return res.Item?.terminalOffAt as string | undefined;
  } catch (err) {
    console.error('Reading when the Live Terminal was switched off failed', err);
    return undefined;
  }
}
