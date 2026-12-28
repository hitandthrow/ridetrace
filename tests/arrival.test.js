import test from 'node:test';
import assert from 'node:assert/strict';
import {arrivalTime, normalize} from '../js/trip.js';

const received = Date.parse('2026-12-28T12:50:00Z');

test('pickup and drop-off use the matching Rapido ETA in India time', () => {
  const data = {eta: 4, riderLocation: {eta: 25}};
  const time = status => arrivalTime(received, normalize({...data, status}).eta);
  assert.equal(time('onTheWay'), '6:24 PM');
  assert.equal(time('started'), '6:45 PM');
  for (const status of ['arrived', 'requested', 'cancelled', 'dropped']) assert.equal(time(status), '');
});

test('estimate uses receipt time and adds the date when crossing midnight IST', () => {
  const late = Date.parse('2026-12-31T18:25:00Z');
  assert.equal(arrivalTime(late, 4), '11:59 PM');
  assert.equal(arrivalTime(late, 5), '12:00 AM · 1 Jan');
  assert.equal(arrivalTime(late + 60000, 4), '12:00 AM · 1 Jan');
  assert.equal(arrivalTime(Date.parse('2026-01-02T06:25:00Z'), 5), '12:00 PM');
});

test('zero is a valid ETA, missing minutes cannot generate an arrival', () => {
  assert.equal(arrivalTime(received, 0), '6:20 PM');
  for (const eta of [null, undefined, NaN, Infinity, -1]) assert.equal(arrivalTime(received, eta), '');
  assert.equal(arrivalTime(undefined, 3), '');
});
