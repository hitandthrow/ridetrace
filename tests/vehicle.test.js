import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {normalize} from '../js/trip.js';

const sprite = readFileSync(new URL('../assets/icons.svg', import.meta.url), 'utf8');
const ride = (displayName, orderType) => normalize({
  status: 'started', orderType, serviceType: {service: {displayName}}
});

test('the five service types have distinct map and panel icons in the sprite', () => {
  const cases = [
    ['Bike', 'bike', 'motorbike'],
    ['E-rickshaw', 'auto', 'e-rickshaw'],
    ['Auto', 'auto', 'auto'],
    ['Cab', 'cab', 'car'],
    ['Cab XL', 'cab_suv', 'cab-xl']
  ];
  for (const [name, order, icon] of cases) {
    const trip = ride(name, order);
    assert.equal(trip.vehicleIcon, icon);
    assert.equal(trip.service, name);
    assert.ok(sprite.includes('id="' + icon + '"'));
  }
});
test('handle service codes, variants and missing names', () => {
  for (const order of ['cab_suv', 'cab-xl', 'CAB XL', 'cabXL', 'suv']) {
    assert.equal(ride('', order).service, 'Cab XL');
  }
  for (const order of ['e_rickshaw', 'E Rickshaw', 'erickshaw', 'e-riksha', 'electric_auto']) {
    assert.equal(ride('', order).service, 'E-rickshaw');
  }
  assert.equal(ride('Cab', 'cab_suv').vehicleIcon, 'cab-xl');
  assert.equal(ride('Auto', 'e_rickshaw').vehicleIcon, 'e-rickshaw');
  assert.equal(ride('Auto Rickshaw', 'auto').vehicleIcon, 'auto');
  assert.equal(ride('Bike Lite', 'bike').service, 'Bike Lite');
  assert.equal(ride('Cab Premium', 'cab_sedan').vehicleIcon, 'car');
  assert.equal(ride('Unknown', '').vehicleIcon, 'navigation');
});
test('keep the fare and payment from the response, including zero fares', () => {
  const trip = normalize({status:'dropped', pricing: {amount:0}, payment:{mode:'upi'}, orderType:'cab_suv'});
  assert.equal(trip.fare, '0');
  assert.equal(trip.payment, 'upi');
  assert.equal(trip.vehicleIcon, 'cab-xl');
  assert.equal(ride('', '').fare, '');
});
