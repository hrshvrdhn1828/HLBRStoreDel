import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import { mockStore } from '@/lib/db/mock-store';
import { istDayStart, LUNCH_FIELDS, type Availability } from '@/lib/availability';

// Lunch breaks live on the executive's own row. Reads name only what is needed (never the password hash), and writes
// touch only the lunch fields, on rows that already exist.
const EXISTS = 'attribute_exists(employeeId)';
const key = (employeeId: string) => ({ TableName: TABLES.DEL_EXECUTIVES, Key: { employeeId } });

const devRows = ((globalThis as unknown as { __delAvailability?: Map<string, Partial<Availability>> }).__delAvailability ??= new Map());

export type ExecutiveRow = Availability & { name: string };

/** One executive's name, store and lunch fields; undefined if there is no such account. */
export async function getExecutiveRow(employeeId: string): Promise<ExecutiveRow | undefined> {
  if (DEV_MODE) {
    const rider = mockStore.getRider(employeeId);
    return rider ? { ...devRows.get(employeeId), employeeId, storeId: rider.storeId, name: rider.name } : undefined;
  }
  const res = await ddb.send(
    new GetCommand({
      ...key(employeeId),
      ProjectionExpression: ['employeeId', 'storeId', '#n', ...LUNCH_FIELDS].join(', '),
      ExpressionAttributeNames: { '#n': 'name' },
      ConsistentRead: true,
    })
  );
  return res.Item as ExecutiveRow | undefined;
}

/** The part of a transaction that gives an executive an order: fails if they have started a lunch. Same as in Coord. */
export function assignmentGuard(employeeId: string) {
  if (DEV_MODE) return null;
  return {
    Update: {
      ...key(employeeId),
      UpdateExpression: 'ADD assignSeq :one',
      ConditionExpression: `${EXISTS} AND (attribute_not_exists(lunchSince) OR lunchSince < :dayStart)`,
      ExpressionAttributeValues: { ':one': 1, ':dayStart': istDayStart(new Date()) },
    },
  };
}

/** Starts lunch, unless an order has been given to them since `seenSeq` was read (before checking that they hold none). */
export async function startLunch(employeeId: string, seenSeq: number | undefined): Promise<boolean> {
  const now = new Date().toISOString();
  if (DEV_MODE) {
    devRows.set(employeeId, { ...devRows.get(employeeId), lunchSince: now });
    return true;
  }
  try {
    await ddb.send(
      new UpdateCommand({
        ...key(employeeId),
        UpdateExpression: 'SET lunchSince = :now',
        ConditionExpression: `${EXISTS} AND ${seenSeq === undefined ? 'attribute_not_exists(assignSeq)' : 'assignSeq = :seen'}`,
        ExpressionAttributeValues: { ':now': now, ...(seenSeq === undefined ? {} : { ':seen': seenSeq }) },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

export async function endLunch(employeeId: string): Promise<void> {
  if (DEV_MODE) {
    const { lunchSince: _s, ...row } = devRows.get(employeeId) ?? {};
    devRows.set(employeeId, row);
    return;
  }
  await ddb.send(new UpdateCommand({ ...key(employeeId), ConditionExpression: EXISTS, UpdateExpression: 'REMOVE lunchSince' }));
}
