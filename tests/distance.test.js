import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceLabel, remainingMetres, normalize, metres} from '../js/trip.js';

const pickup = {lat: 28, lng: 77};
const bend = {lat: 28.02, lng: 77};
const drop = {lat: 28.02, lng: 77.01};
const pos = {lat: 28.01, lng: 77};
const trip = {
  ...normalize({status: 'started', pickupLocation: pickup, dropLocation: drop, riderLocation: pos}),
  path: [pickup, bend, drop]
};

test('count only the remaining part of a full route, including turns', () => {
  const expected = metres(pos, bend) + metres(bend, drop);
  for (const path of [trip.path, trip.path.slice().reverse(), [pos, bend, drop], [pos, pos, bend, drop]]) {
    const left = remainingMetres({...trip, path});
    assert.ok(Math.abs(left - expected) < 1);
    assert.ok(left > metres(pos, drop));
  }
  assert.ok(Math.abs(remainingMetres({...trip, pos: bend}) - metres(bend, drop)) < 1);
  assert.equal(remainingMetres({...trip, pos: drop}), 0);
});

test('match the current stop, tolerate road snapping and do not mutate the map path', () => {
  const path = Object.freeze([pickup, pos]);
  const approach = {...trip, phase: 'pickup', path, pos: {...pos, lng: 77.0001}};
  assert.equal(distanceLabel(remainingMetres(approach)), '≈ 1.1 km left');
  assert.equal(remainingMetres({...approach, phase: 'ride'}), null);
  assert.equal(remainingMetres({...approach, pickup: null}), null);
  assert.equal(distanceLabel(remainingMetres({...trip, drop: {...drop, lat: 28.0202}})), '≈ 2.1 km left');
});

test('skip stale, missing, unrelated or degenerate geometry and inactive rides', () => {
  for (const change of [
    {pos: null}, {drop: null}, {path: []}, {path: [drop]}, {pos: drop, path: [drop, drop]},
    {path: [pos, bend]}, {pos: {lat: 28.01, lng: 77.01}}
  ]) assert.equal(remainingMetres({...trip, ...change}), null);
  for (const phase of ['done', 'cancelled', 'waiting', 'arrived', 'unknown']) {
    assert.equal(remainingMetres({...trip, phase}), null);
  }
});

test('route estimates use readable units and avoid false precision at arrival', () => {
  for (const value of [null, undefined, NaN, Infinity, -10]) assert.equal(distanceLabel(value), '');
  for (const value of [0, 23, 49]) assert.equal(distanceLabel(value), '< 50 m left');
  assert.equal(distanceLabel(453), '≈ 450 m left');
  assert.equal(distanceLabel(999), '≈ 1.0 km left');
  assert.equal(distanceLabel(7352), '≈ 7.4 km left');
});
