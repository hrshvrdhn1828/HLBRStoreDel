// node --test tests/orderDays.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { daysBack, deliveredToday, readRange } from '../src/lib/orderDays.ts';

// 16:30 India time on 15 December.
const now = new Date('2026-12-15T11:00:00Z');

test('days are counted from midnight in India', () => {
  assert.equal(daysBack(0, now), '2026-12-14T18:30:00.000Z');
  assert.equal(daysBack(14, now), '2026-11-30T18:30:00.000Z');
});
test('delivered today goes by arrival, or by when it was placed', () => {
  assert.equal(deliveredToday({ createdAt: '2026-12-14T10:00:00.000Z', arrivedAt: '2026-12-15T04:00:00.000Z' }, now), true);
  assert.equal(deliveredToday({ createdAt: '2026-12-15T04:00:00.000Z' }, now), true);
  assert.equal(deliveredToday({ createdAt: '2026-12-14T10:00:00.000Z' }, now), false);
});
test('a range needs both dates, in order, at most 31 days', () => {
  assert.deepEqual(readRange('2026-12-01', '2026-12-31'), { from: '2026-12-01', to: '2026-12-31' });
  for (const [a, b] of [['2026-12-01', ''], ['2026-12-02', '2026-12-01'], ['2026-11-30', '2026-12-31'], ['2026-02-31', '2026-03-02']]) assert.ok('error' in readRange(a, b));
});
