import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize, rideHistory, directionsURL} from '../js/trip.js';
import {estimateRoute} from '../js/google.js';

const pickup = {lat: 28.63, lng: 77.21};
const turn = {lat: 28.631, lng: 77.21};
const drop = {lat: 28.631, lng: 77.212};
const path = [pickup, turn, drop];
const ride = normalize({status: 'started', pickupLocation: pickup, dropLocation: drop});
const done = normalize({status: 'completed', riderLocation: turn});

test('a freshly opened completed ride shows both stops without the captain', () => {
  const trip = rideHistory()({...done, pickup, drop, path: path.slice().reverse()});
  assert.deepEqual(trip.path, path);
  assert.equal(trip.pos, null);
  assert.equal(trip.routeLabel, 'Rapido route');
  const url = new URL(directionsURL(trip));
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.searchParams.get('origin'), '28.63,77.21');
  assert.equal(url.searchParams.get('destination'), '28.631,77.212');
});

test('retain an earlier full route and addresses when the final response is sparse', () => {
  const update = rideHistory();
  update({...ride, path, from: 'A', to: 'B'});
  update({...ride, path: [turn, drop]});
  const trip = update({...done, path: [turn, drop]});
  assert.deepEqual(trip.path, path);
  assert.equal(trip.routeLabel, 'Planned Rapido route');
  assert.equal(trip.from, 'A');
  assert.equal(trip.to, 'B');
  assert.deepEqual(trip.pickup, pickup);
  assert.deepEqual(trip.drop, drop);
  assert.equal(directionsURL(rideHistory()(done)), '');
});

test('sample only the ride itself and prefer a complete final polyline', () => {
  const update = rideHistory();
  update({...ride, phase: 'pickup', pos: drop, path: [drop, pickup]});
  for (const pos of [pickup, pickup, turn, drop]) update({...ride, pos});
  const tracked = update(done);
  assert.deepEqual(tracked.path, path);
  assert.equal(tracked.routeLabel, 'Tracked positions');
  assert.equal(update({...done, path}).routeLabel, 'Rapido route');
});

test('reject the approach, stale destinations, large GPS gaps and partial routes', () => {
  const update = rideHistory();
  update({...ride, phase: 'pickup', path: [drop, pickup]});
  update({...ride, pos: pickup});
  update({...ride, pos: {lat: 29, lng: 77}});
  update({...ride, pos: drop});
  assert.deepEqual(update({...done, path: [turn, drop]}).path, []);
  update({...ride, path});
  assert.deepEqual(update({...done, drop: {lat: 28.67, lng: 77.25}}).path, []);
  const cancelled = normalize({status: 'cancelled'});
  assert.equal(update(cancelled), cancelled);
});

test('request only Google route geometry with the two stops', async t => {
  const original = globalThis.google;
  t.after(() => {
    if (original) globalThis.google = original;
    else delete globalThis.google;
  });
  globalThis.google = {maps: {async importLibrary(name) {
    assert.equal(name, 'routes');
    return {Route: {async computeRoutes(request) {
      assert.deepEqual(request, {origin: pickup, destination: drop, travelMode: 'DRIVING', fields: ['path']});
      return {routes: [{path: path.map(p => ({toJSON: () => p}))}]};
    }}};
  }}};
  assert.deepEqual(await estimateRoute({...ride, otp: '1234'}), path);
});
