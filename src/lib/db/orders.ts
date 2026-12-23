import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type QueryCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { assignmentGuard } from '@/lib/db/availability';
import { ddb, ORDERS_STORE_INDEX, TABLES } from '@/lib/dynamodb';
import { DEV_MODE } from '@/lib/dev-mode';
import { MAX_PASSCODE_ATTEMPTS } from '@/lib/constants';
import { mockStore } from '@/lib/db/mock-store';
import { pendingReturn } from '@/lib/returns';
import { daysBack, LOOKBACK_DAYS } from '@/lib/orderDays';
import type { Order, OrderStatus, PaymentChannel, RiderOrder, ParcelReturn } from '@/types';

/** Drops the secret fields so they can never reach a rider's browser. */
export function toRiderOrder(order: Order): RiderOrder {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { deliveryPasscode, passcodeAttempts, ...rest } = order;
  // The customer's number never leaves the server: the rider reaches them through Call customer.
  return { ...rest, mobileNumber: '' };
}

/** One store's orders placed since a time that count towards a day: delivered, or reported at the door (the first visit counts). */
export async function listDeliveredSince(storeId: string, since: string): Promise<RiderOrder[]> {
  if (DEV_MODE) return mockStore.listOrdersSince(storeId, since).filter((o) => o.status === 'delivered' || o.firstVisit || o.issue?.atDoor).map(toRiderOrder);

  const items: Order[] = [];
  let lastKey: QueryCommandInput['ExclusiveStartKey'];
  do {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLES.ORDERS,
        IndexName: ORDERS_STORE_INDEX,
        KeyConditionExpression: 'storeId = :storeId AND createdAt >= :since',
        FilterExpression: '#status = :delivered OR attribute_exists(firstVisit) OR #issue.atDoor = :true',
        ExpressionAttributeNames: { '#status': 'status', '#issue': 'issue' },
        ExpressionAttributeValues: { ':storeId': storeId, ':since': since, ':delivered': 'delivered', ':true': true },
        ExclusiveStartKey: lastKey,
      })
    );
    items.push(...((res.Items as Order[]) ?? []));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return items.map(toRiderOrder);
}

/**
 * One store's orders in the given statuses, newest first, placed between `since` (by default two weeks ago, so the whole
 * history is never read) and `until`. Queries the storeId-createdAt-index GSI and filters by status; paginates because a Query reads at most 1 MB *before* the filter is
 * applied — one page could otherwise hide matching orders.
 */
export async function listOrdersByStatus(
  storeId: string,
  statuses: OrderStatus[],
  since = daysBack(LOOKBACK_DAYS),
  until = '9999'
): Promise<RiderOrder[]> {
  if (DEV_MODE) return mockStore.listOrdersByStatus(storeId, statuses).filter((o) => o.createdAt >= since && o.createdAt <= until).map(toRiderOrder);

  const values = Object.fromEntries(statuses.map((s, i) => [`:s${i}`, s]));
  const params: QueryCommandInput = {
    TableName: TABLES.ORDERS,
    IndexName: ORDERS_STORE_INDEX,
    KeyConditionExpression: 'storeId = :storeId AND createdAt BETWEEN :since AND :until',
    FilterExpression: `#status IN (${Object.keys(values).join(', ')})`,
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':storeId': storeId, ':since': since, ':until': until, ...values },
    ScanIndexForward: false,
  };

  const items: Order[] = [];
  let lastKey: QueryCommandInput['ExclusiveStartKey'];
  do {
    const res = await ddb.send(new QueryCommand({ ...params, ExclusiveStartKey: lastKey }));
    items.push(...((res.Items as Order[]) ?? []));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);

  return items.map(toRiderOrder);
}

/** Full order including the passcode — server-side use only, never return this from a route. */
export async function getOrder(orderId: string): Promise<Order | null> {
  if (DEV_MODE) return mockStore.getOrder(orderId);

  const res = await ddb.send(new GetCommand({ TableName: TABLES.ORDERS, Key: { orderId } }));
  return (res.Item as Order) ?? null;
}

/** Backstop for when there was no arrival photo (which notes it first): the executive has started collecting (Collect Payment, or the QR): from then the customer's own Pay Now is closed (the storefront reads this). */
export async function markDoorQr(orderId: string): Promise<void> {
  if (DEV_MODE) return;
  await ddb.send(
    new UpdateCommand({
      TableName: TABLES.ORDERS,
      Key: { orderId },
      UpdateExpression: 'SET doorQrAt = if_not_exists(doorQrAt, :now)',
      ConditionExpression: 'attribute_exists(orderId)',
      ExpressionAttributeValues: { ':now': new Date().toISOString() },
    })
  );
}

/**
 * Atomically spends one passcode attempt. Returns false once the order is out of attempts,
 * so concurrent guesses can't overshoot the limit.
 */
export async function consumePasscodeAttempt(orderId: string): Promise<boolean> {
  if (DEV_MODE) return mockStore.consumePasscodeAttempt(orderId);

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'ADD passcodeAttempts :one',
        ConditionExpression:
          'attribute_exists(orderId) AND (attribute_not_exists(passcodeAttempts) OR passcodeAttempts < :max)',
        ExpressionAttributeValues: { ':one': 1, ':max': MAX_PASSCODE_ATTEMPTS },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/**
 * Marks an order paid at the door, once (false if it already is). `recordedBy` is the rider when they took the money
 * by hand; a payment confirmed by Cashfree has none. The invoice Lambda acts as soon as this is written.
 */
export async function recordPayment(order: Order, channel: PaymentChannel, recordedBy?: string, transaction?: Pick<NonNullable<Order['payments']>, 'cfPaymentId' | 'bankReference'>): Promise<boolean> {
  const payments: Order['payments'] = {
    ...order.payments,
    paymentStatus: 'paid',
    // Orders placed before paymentType existed get it here.
    paymentType: order.payments?.paymentType ?? 'postpaid',
    paymentMethod: 'pod',
    paymentChannel: channel,
    paidAt: new Date().toISOString(),
    ...(recordedBy ? { paymentRecordedBy: recordedBy } : {}),
    ...transaction,
  };
  if (DEV_MODE) return mockStore.recordPayment(order.orderId, payments);

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId: order.orderId },
        UpdateExpression: 'SET payments = :payments',
        ConditionExpression: 'attribute_exists(orderId) AND (attribute_not_exists(payments.paymentStatus) OR payments.paymentStatus <> :paid)',
        ExpressionAttributeValues: { ':payments': payments, ':paid': 'paid' },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** Records the arrival, once, while this executive still has the order out. False otherwise. */
export async function markArrived(order: Order, riderId: string, photoKey: string, at: string, seconds?: number): Promise<boolean> {
  if (DEV_MODE) return mockStore.markArrived(order.orderId, riderId, photoKey, at, seconds);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId: order.orderId },
        // doorQrAt closes the customer's own Pay Now (the storefront reads it): the executive is at the door from now.
        UpdateExpression: `SET arrivedAt = :at, arrivedBy = :by, arrivalPhotoKey = :key, doorQrAt = if_not_exists(doorQrAt, :at)${seconds === undefined ? '' : ', deliverySeconds = :s'} REMOVE passRequest`,
        ConditionExpression:
          '#status = :dispatched AND attribute_not_exists(arrivedAt) AND (attribute_not_exists(assignedTo) OR assignedTo = :by)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':at': at, ':by': riderId, ':key': photoKey, ':dispatched': 'dispatched', ...(seconds === undefined ? {} : { ':s': seconds }) },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** Sets or clears "the customer has issues accepting", while this executive is there and no report has been sent. */
export async function setDoorFlag(orderId: string, riderId: string, flagged: boolean): Promise<boolean> {
  if (DEV_MODE) return mockStore.setDoorFlag(orderId, riderId, flagged);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: flagged ? 'SET doorFlag = :flag' : 'REMOVE doorFlag',
        ConditionExpression:
          '#status = :dispatched AND attribute_exists(arrivedAt) AND (attribute_not_exists(assignedTo) OR assignedTo = :by) AND attribute_not_exists(#issue)',
        ExpressionAttributeNames: { '#status': 'status', '#issue': 'issue' },
        ExpressionAttributeValues: { ':dispatched': 'dispatched', ':by': riderId, ...(flagged ? { ':flag': { by: riderId, at: new Date().toISOString() } } : {}) },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** How far back a return still on its way is looked for. */
const RETURN_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

/** The store's orders with goods still on their way back. */
export async function listReturns(storeId: string): Promise<RiderOrder[]> {
  const since = new Date(Date.now() - RETURN_LOOKBACK_MS).toISOString();
  if (DEV_MODE) return mockStore.listOrdersSince(storeId, since).filter((o) => pendingReturn(o)).map(toRiderOrder);
  const items: Order[] = [];
  let lastKey: QueryCommandInput['ExclusiveStartKey'];
  do {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLES.ORDERS,
        IndexName: ORDERS_STORE_INDEX,
        KeyConditionExpression: 'storeId = :storeId AND createdAt >= :since',
        FilterExpression: 'attribute_exists(#return) AND attribute_not_exists(#return.#received)',
        ExpressionAttributeNames: { '#return': 'parcelReturn', '#received': 'received' },
        ExpressionAttributeValues: { ':storeId': storeId, ':since': since },
        ExclusiveStartKey: lastKey,
      })
    );
    items.push(...((res.Items as Order[]) ?? []));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return items.map(toRiderOrder);
}

/** Writes the next state of a return, only if nobody else has changed it and the store hasn't received it. */
export async function saveReturn(orderId: string, rev: number, next: ParcelReturn): Promise<boolean> {
  if (DEV_MODE) return mockStore.saveReturn(orderId, rev, next);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'SET #return = :next',
        ConditionExpression: '#return.#rev = :rev AND attribute_not_exists(#return.#received)',
        ExpressionAttributeNames: { '#return': 'parcelReturn', '#rev': 'rev', '#received': 'received' },
        ExpressionAttributeValues: { ':next': next, ':rev': rev },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** Moves a dispatched order to delivered. Returns false if it was no longer dispatched, or a parcel problem arrived. */
export async function markDelivered(orderId: string, riderId: string, replacement = false): Promise<boolean> {
  if (DEV_MODE) return mockStore.markDelivered(orderId, riderId);

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        // Delivering a replacement also completes the report.
        UpdateExpression: `SET #status = :delivered, deliveredAt = :at, deliveredBy = :by${replacement ? ', #issue.#state = :replaced' : ''} REMOVE passRequest, doorFlag`,
        // Not if the customer reported a parcel problem as the passcode was being entered.
        ConditionExpression: replacement ? '#status = :dispatched AND #issue.#state = :replacing' : '#status = :dispatched AND (attribute_not_exists(#issue) OR #issue.#state <> :replace)',
        ExpressionAttributeNames: { '#status': 'status', '#issue': 'issue', '#state': 'state' },
        ExpressionAttributeValues: {
          ...(replacement ? { ':replaced': 'replaced', ':replacing': 'replacing' } : { ':replace': 'replace' }),
          ':delivered': 'delivered',
          ':dispatched': 'dispatched',
          ':at': new Date().toISOString(),
          ':by': riderId,
        },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

type PassRequest = NonNullable<Order['passRequest']>;

/** Asks another executive to take an order. Only while the asker still holds it and hasn't arrived. */
export async function requestPass(orderId: string, asked: PassRequest): Promise<boolean> {
  if (DEV_MODE) return mockStore.requestPass(orderId, asked);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'SET passRequest = :p',
        ConditionExpression: '#status = :dispatched AND assignedTo = :from AND attribute_not_exists(arrivedAt) AND attribute_not_exists(passRequest)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':p': asked, ':from': asked.from, ':dispatched': 'dispatched' },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** Notes that the giver is on the handover floor, once, while the request still stands. */
export async function markHandover(orderId: string, asked: PassRequest, handover: NonNullable<PassRequest['handover']>): Promise<boolean> {
  if (DEV_MODE) return mockStore.markHandover(orderId, handover);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'SET passRequest.handover = :h',
        ConditionExpression: '#status = :dispatched AND assignedTo = :from AND attribute_not_exists(arrivedAt) AND passRequest.#at = :at AND attribute_not_exists(passRequest.handover)',
        ExpressionAttributeNames: { '#status': 'status', '#at': 'at' },
        ExpressionAttributeValues: { ':h': handover, ':from': asked.from, ':at': asked.at, ':dispatched': 'dispatched' },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/** Withdraws or declines exactly this request. */
export async function clearPassRequest(orderId: string, asked: PassRequest): Promise<boolean> {
  if (DEV_MODE) return mockStore.clearPassRequest(orderId);
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'REMOVE passRequest',
        ConditionExpression: 'passRequest.#at = :at',
        ExpressionAttributeNames: { '#at': 'at' },
        ExpressionAttributeValues: { ':at': asked.at },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

/**
 * The asked executive takes the order: it becomes theirs and the pass is recorded in the form HLBRStoreCoord writes and
 * the incentives Lambda reads. It is timed by the giver's floor photo if there is one, so a late acceptance counts
 * against the taker; otherwise now (by the server). "lunch": the taker has started one.
 */
export async function acceptPass(order: Order, asked: PassRequest, onward?: PassRequest): Promise<'ok' | 'changed' | 'lunch'> {
  const now = new Date().toISOString();
  const pass = {
    from: asked.from,
    to: asked.to,
    at: asked.handover?.at ?? now,
    by: asked.from,
    ...(asked.handover ? { acceptedAt: now, photoKey: asked.handover.photoKey } : {}),
  };
  if (DEV_MODE) return mockStore.acceptPass(order.orderId, pass, onward) ? 'ok' : 'changed';
  const update = {
    TableName: TABLES.ORDERS,
    Key: { orderId: order.orderId },
    // `onward` is the relay's next handover, from the executive now taking it.
    UpdateExpression: `SET assignedTo = :to, passes = list_append(if_not_exists(passes, :none), :pass)${onward ? ', passRequest = :next' : ' REMOVE passRequest'}`,
    // A floor photo taken since the request was read must not be lost: the taker is asked to accept again.
    ConditionExpression: `#status = :dispatched AND assignedTo = :from AND attribute_not_exists(arrivedAt) AND passRequest.#at = :at${asked.handover ? '' : ' AND attribute_not_exists(passRequest.handover)'}`,
    ExpressionAttributeNames: { '#status': 'status', '#at': 'at' },
    ExpressionAttributeValues: { ':to': asked.to, ':from': asked.from, ':at': asked.at, ':pass': [pass], ':none': [], ':dispatched': 'dispatched', ...(onward ? { ':next': onward } : {}) },
  };
  const guard = assignmentGuard(asked.to);
  try {
    if (guard) await ddb.send(new TransactWriteCommand({ TransactItems: [{ Update: update }, guard] }));
    else await ddb.send(new UpdateCommand(update));
    return 'ok';
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return 'changed';
    if (err instanceof TransactionCanceledException) return err.CancellationReasons?.[1]?.Code === 'ConditionalCheckFailed' ? 'lunch' : 'changed';
    throw err;
  }
}

const CALL_GAP_MS = 30_000;
const MAX_CALLS_PER_ORDER = 10;

/** Takes one of this order's allowed calls for this side; false when it is too soon or they are used up. */
export async function claimCall(orderId: string): Promise<boolean> {
  if (DEV_MODE) return true;
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLES.ORDERS,
        Key: { orderId },
        UpdateExpression: 'SET riderCalledAt = :now ADD riderCallCount :one',
        ConditionExpression:
          'attribute_exists(orderId) AND (attribute_not_exists(riderCalledAt) OR riderCalledAt < :cutoff) AND (attribute_not_exists(riderCallCount) OR riderCallCount < :max)',
        ExpressionAttributeValues: {
          ':now': new Date().toISOString(),
          ':cutoff': new Date(Date.now() - CALL_GAP_MS).toISOString(),
          ':one': 1,
          ':max': MAX_CALLS_PER_ORDER,
        },
      })
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}
