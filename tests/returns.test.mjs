import test from 'node:test';
import assert from 'node:assert/strict';
import { markReached, meetingFloor, receiverOf, takeOver } from '../src/lib/returns.ts';

const back = { what: 'parcel', holder: 'C', via: ['B', 'A'], rev: 1, legs: [] };
const all = () => true;

test('goods go down one at a time, skipping whoever is not free, then to the store', () => {
  assert.equal(receiverOf(back, all), 'B');
  assert.equal(receiverOf(back, (id) => id !== 'B'), 'A');
  const atB = takeOver(back, 'B', 't1', all);
  assert.deepEqual([atB.holder, atB.via, atB.rev, atB.legs[0].from], ['B', ['A'], 2, 'C']);
  const atA = takeOver(atB, 'A', 't2', all);
  assert.equal(receiverOf(atA, all), undefined);
  assert.equal(takeOver(back, 'A', 't1', all), null);
});

test('a floor photo fixes who takes it and when the leg is timed', () => {
  const waiting = markReached(back, 'B', 't1', 'k');
  const taken = takeOver(waiting, 'B', 't5', () => false);
  assert.deepEqual([taken.legs[0].at, taken.legs[0].acceptedAt, taken.legs[0].photoKey, taken.reached], ['t1', 't5', 'k', undefined]);
});

test('they meet on the highest floor of the one taking over', () => {
  assert.equal(meetingFloor(['Ground Floor', '10th Floor', '2nd Floor']), '10th Floor');
  assert.equal(meetingFloor(undefined), undefined);
});
