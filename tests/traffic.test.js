import test from 'node:test';
import assert from 'node:assert/strict';
import {trafficLeg, trafficMinutes, refreshTraffic} from '../js/traffic.js';

const trip = {
  pos: {lat: 28.6328, lng: 77.2197}, pickup: {lat: 28.625, lng: 77.22},
  drop: {lat: 28.6129, lng: 77.2295}, phase: 'pickup', mode: 'bike',
  eta: 9, otp: '5432', path: [{lat: 28.629, lng: 77.212}]
};
const makeSession = () => ({
  trip: {...trip}, engine: 'google', controller: new AbortController()
});

test('traffic request uses the captain and the current target, without trip details or geometry', () => {
  const {request} = trafficLeg(trip);
  assert.deepEqual(request, {
    origins: [trip.pos], destinations: [trip.pickup], travelMode: 'TWO_WHEELER',
    routingPreference: 'TRAFFIC_AWARE', fields: ['durationMillis', 'condition', 'fallbackInfo']
  });
  const ride = trafficLeg({...trip, phase:'ride', mode:'car'});
  assert.deepEqual(ride.request.destinations, [trip.drop]);
  assert.equal(ride.request.travelMode, 'DRIVING');
  for (const phase of ['arrived','waiting','done','cancelled','unknown']) {
    assert.equal(trafficLeg({...trip, phase}), null);
  }
  assert.equal(trafficLeg({...trip, pos:null}), null);
  assert.equal(trafficLeg({...trip, pickup:null}), null);
});

test('use Google duration in minutes only for a successful traffic result', async t => {
  let item;
  const old = globalThis.google;
  globalThis.google = {maps:{importLibrary: async lib => {
    assert.equal(lib,'routes');
    return {RouteMatrix:{computeRouteMatrix: async () => ({matrix:{rows:[{items:[item]}]}})}};
  }}};
  t.after(() => {globalThis.google = old});
  for (const [durationMillis, value] of [[0,0],[61000,2],[360000,6],[-1,null],[Infinity,null],[undefined,null]]) {
    item = {condition:'ROUTE_EXISTS',durationMillis};
    assert.equal(await trafficMinutes({}),value);
  }
  item = {condition:'ROUTE_NOT_FOUND',durationMillis:60000};
  assert.equal(await trafficMinutes({}),null);
  item = {condition:'ROUTE_EXISTS',durationMillis:60000,fallbackInfo:{routingMode:'TRAFFIC_UNAWARE'}};
  assert.equal(await trafficMinutes({}),null);
});

test('limit traffic requests and refresh from the latest GPS coordinates', async () => {
  const s = makeSession(), calls = [];
  const compute = async req => { calls.push(req); return 4; };
  await refreshTraffic(s,()=>{},compute,0);
  s.trip.pos = {lat:28.628,lng:77.221};
  await refreshTraffic(s,()=>{},compute,59000);
  assert.equal(calls.length,1);
  assert.equal(s.traffic.minutes,4);
  await refreshTraffic(s,()=>{},compute,60000);
  assert.deepEqual(calls[1].origins, [s.trip.pos]);
  await refreshTraffic(s,()=>{},async () => {throw Error('offline')},120000);
  assert.equal(s.traffic.minutes,null);
  assert.equal(s.trip.eta,9);
  s.engine='streets';
  await refreshTraffic(s,()=>{},compute,180000);
  assert.equal(s.traffic,null);
  assert.equal(calls.length,2);
});

test('a late pickup estimate cannot overwrite the drop-off ETA or revive a finished ride', async () => {
  const s = makeSession();
  let resolve;
  const slow = refreshTraffic(s,()=>assert.fail('stale update'),()=>new Promise(r=>{resolve=r}),0);
  s.trip.phase = 'ride';
  await refreshTraffic(s,()=>{},async ()=>12,4000);
  resolve(2);
  await slow;
  assert.equal(s.traffic.minutes,12);
  s.trip.phase = 'done';
  await refreshTraffic(s,()=>{},async ()=>assert.fail('ended'),8000);
  assert.equal(s.traffic,null);
});
