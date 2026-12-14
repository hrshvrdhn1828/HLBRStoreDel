import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { ddb, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import { mockStore } from '@/lib/db/mock-store';
import { dutyCheckOn } from '@/lib/dutyCheckOn';
import { getTerminalOffAt } from '@/lib/db/terminal';
import { COVER_FIELDS, isOnDuty, istDate, istTime, LUNCH_FIELDS, notOnStartedLunch, type Availability } from '@/lib/availability';

// Lunch breaks live on the executive's own row. Reads name only what is needed (never the password hash), and writes
// touch only the lunch fields, on rows that already exist.
const EXISTS = 'attribute_exists(employeeId)';
const key = (employeeId: string) => ({ TableName: TABLES.DEL_EXECUTIVES, Key: { employeeId } });

// Dev mode has no Coord beside it: the second executive gets a sample lunch time that is running when first read.
const sampleLunch = (): Map<string, Partial<Availability>> => {
  const now = new Date();
  const inAnHour = istTime(new Date(now.getTime() + 60 * 60 * 1000));
  return new Map([['HLBR-STORE-DEL-2', { plannedDate: istDate(now), plannedFrom: istTime(now), plannedTo: inAnHour > istTime(now) ? inAnHour : '23:59' }]]);
};
const devRows = ((globalThis as unknown as { __delAvailability?: Map<string, Partial<Availability>> }).__delAvailability ??= sampleLunch());

export type ExecutiveRow = Availability & { name: string };

/** One executive's name, store and availability fields; undefined if there is no such account. */
export async function getExecutiveRow(employeeId: string): Promise<ExecutiveRow | undefined> {
  const row = await readRow(employeeId);
  if (!row || !dutyCheckOn()) return row;
  return { ...row, offDuty: !isOnDuty(row, await getTerminalOffAt(row.storeId)) };
}

async function readRow(employeeId: string): Promise<ExecutiveRow | undefined> {
  if (DEV_MODE) {
    const rider = mockStore.getRider(employeeId);
    return rider ? { ...devRows.get(employeeId), employeeId, storeId: rider.storeId, name: rider.name } : undefined;
  }
  const res = await ddb.send(
    new GetCommand({
      ...key(employeeId),
      ProjectionExpression: ['employeeId', 'storeId', '#n', ...LUNCH_FIELDS, ...COVER_FIELDS.map((f) => `#${f}`)].join(', '),
      ExpressionAttributeNames: { '#n': 'name', ...Object.fromEntries(COVER_FIELDS.map((f) => [`#${f}`, f])) },
      ConsistentRead: true,
    })
  );
  return res.Item as ExecutiveRow | undefined;
}

/** Switches the executive on or off for new orders. */
export async function setOnDuty(employeeId: string, on: boolean): Promise<void> {
  const now = new Date().toISOString();
  if (DEV_MODE) {
    const { onDutySince: _o, ...row } = devRows.get(employeeId) ?? {};
    devRows.set(employeeId, on ? { ...row, onDutySince: now } : row);
    return;
  }
  await ddb.send(
    new UpdateCommand({
      ...key(employeeId),
      ConditionExpression: EXISTS,
      ...(on ? { UpdateExpression: 'SET onDutySince = :now', ExpressionAttributeValues: { ':now': now } } : { UpdateExpression: 'REMOVE onDutySince' }),
    })
  );
}

/** The part of a transaction that gives an executive an order: fails if they have started a lunch. Same as in Coord. */
export function assignmentGuard(employeeId: string) {
  if (DEV_MODE) return null;
  const free = notOnStartedLunch();
  return {
    Update: {
      ...key(employeeId),
      UpdateExpression: 'ADD assignSeq :one',
      ConditionExpression: `${EXISTS} AND (${free.condition})`,
      ExpressionAttributeValues: { ':one': 1, ...free.values },
    },
  };
}

/** Starts lunch (the caller checks it is the manager's time), unless an order has been given to them since `seenSeq` was read (before checking that they hold none). */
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

/** Back before the time is up: today's lunch time ends now, so orders can come again. */
export async function endLunch(employeeId: string): Promise<void> {
  const now = new Date();
  if (DEV_MODE) {
    const { lunchSince: _s, ...row } = devRows.get(employeeId) ?? {};
    devRows.set(employeeId, { ...row, plannedTo: istTime(now) });
    return;
  }
  await ddb.send(
    new UpdateCommand({
      ...key(employeeId),
      UpdateExpression: 'SET plannedTo = :time REMOVE lunchSince',
      ConditionExpression: `${EXISTS} AND plannedDate = :today`,
      ExpressionAttributeValues: { ':time': istTime(now), ':today': istDate(now) },
    })
  );
}
