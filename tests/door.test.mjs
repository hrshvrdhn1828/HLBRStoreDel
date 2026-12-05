import test from 'node:test';
import assert from 'node:assert/strict';
import { canFlag, doorBlock } from '../src/lib/door.ts';

const out = { status: 'dispatched', arrivedAt: 'now', payments: { paymentStatus: 'pending' } };
const report = { atDoor: true, state: 'replace', type: 'missing', items: [] };

test('only an arrived, unpaid parcel without a report can be flagged', () => {
  assert.equal(canFlag(out), true);
  for (const change of [{ arrivedAt: undefined }, { status: 'delivered' }, { payments: { paymentStatus: 'paid' } }, { doorFlag: {} }, { issue: report }]) {
    assert.equal(canFlag({ ...out, ...change }), false);
  }
});

test('no money or passcode while flagged or reported; a payment that came in anyway lifts the flag alone', () => {
  assert.equal(doorBlock(out), null);
  assert.ok(doorBlock({ ...out, doorFlag: {} }));
  assert.equal(doorBlock({ ...out, doorFlag: {}, payments: { paymentStatus: 'paid' } }), null);
  assert.ok(doorBlock({ ...out, payments: { paymentStatus: 'paid' }, issue: report }));
  assert.equal(doorBlock({ ...out, issue: { ...report, state: 'cancelled' } }), null);
});

test('the replacement trip pays and delivers like any other', () => {
  assert.equal(doorBlock({ ...out, issue: { ...report, state: 'replacing' } }), null);
});
