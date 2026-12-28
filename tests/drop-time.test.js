import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize} from '../js/trip.js';

const drop = (droppedAt, status = 'dropped') =>
  normalize({message: {data: {status, droppedAt}}}).droppedAt;

test('preserve a Rapido clock reading without inventing a date', () => {
  for (const value of ['6:27 PM', ' 06:27 pm ', '6:27PM', '18:27', '18:27:05']) {
    assert.deepEqual(drop(value), {time: '6:27 PM', date: ''});
  }
  assert.equal(drop('00:00').time, '12:00 AM');
  assert.equal(drop('12:00').time, '12:00 PM');
  assert.equal(drop('12:05 AM').time, '12:05 AM');
});

test('only completed rides can have a drop time', () => {
  for (const status of ['started', 'arrived', 'cancelled', 'onTheWay', 'requested']) {
    assert.equal(drop('2:14 PM', status), null);
  }
  for (const status of ['completed', 'dropped', 'finished', 'ended']) {
    assert.equal(drop('2:14 PM', status).time, '2:14 PM');
  }
});

test('invalid or missing drop times never become a timestamp', () => {
  for (const value of [null, undefined, '', '-', 'pending', {}, 0, '0:20 pm', '25:10', '8:60', '14:20 PM', '2026-01-02T08:30:00', '2026-02-30T08:30:00Z']) {
    assert.equal(drop(value), null);
  }
});

test('absolute drop times include the Indian calendar date across midnight', () => {
  const iso = '2026-01-01T19:03:00Z';
  for (const value of [iso, Date.parse(iso), String(Date.parse(iso) / 1000), '2026-01-02T00:33:00+05:30']) {
    assert.deepEqual(drop(value), {time: '12:33 AM', date: '2 Jan 2026'});
  }
});
