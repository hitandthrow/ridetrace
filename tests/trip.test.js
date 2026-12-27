import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize,
  parseID,
  decode,
  motion
} from '../js/trip.js';
import {
  avatarURL,
  imagePath
} from '../js/avatar.js';
import worker from '../avatar-worker/worker.js';

const pickupLocation = {
  lat: 12.97,
  lng: 77.58
};
const dropLocation = {
  lat: 12.98,
  lng: 77.6
};
const riderLocation = {
  lat: 12.96,
  lng: 77.59,
  eta: 123
};
const raw = {
  eta: 999,
  riderLocation,
  pickupLocation,
  dropLocation,
  orderType: 'Bike',
  status: 'onTheWay'
};
test('accept a trip ID, a Rapido URL and a shared message, reject foreign links', () => {
  for (const value of ['abc123', 'https://trk.rapido.bike/RAPIDO/abc123?q=1', 'Follow me https://trk.rapido.bike/RAPIDO/abc123 now']) assert.equal(parseID(value), 'abc123');
  for (const value of ['abc/123', 'https://trk.rapido.bike.evil.test/RAPIDO/abc123', 'https://a.trk.rapido.bike/RAPIDO/abc123', '<img>']) assert.equal(parseID(value), '');
});
test('Rapido pickup and in-ride ETA sources are distinct', () => {
  assert.equal(normalize(raw).eta, 999);
  assert.equal(normalize({
    message: {
      data: {
        ...raw,
        status: 'started'
      }
    }
  }).eta, 123);
  assert.equal(normalize({
    ...raw,
    status: 'onGoing',
    riderLocation: null
  }).eta, 999);
  assert.equal(normalize({
    ...raw,
    status: 'started',
    riderLocation: {
      eta: '0'
    }
  }).eta, 0);
  assert.equal(normalize({
    ...raw,
    eta: '7 mins'
  }).eta, 7);
  assert.equal(normalize({
    ...raw,
    eta: null,
    riderLocation: null
  }).eta, null);
  assert.equal(normalize({
    ...raw,
    eta: '-',
    riderLocation: {
      eta: -1
    }
  }).eta, null);
  for (const status of ['arrived', 'completed', 'cancelled', 'unknown', 'requested']) {
    assert.equal(normalize({
      ...raw,
      status
    }).eta, null);
  }
});
test('OTP is discarded outside known pre-start states', () => {
  for (const status of ['requested', 'accepted', 'arrived', 'onTheWay']) {
    assert.equal(normalize({
      ...raw,
      status,
      otp: '0284'
    }).otp, '0284');
  }
  for (const status of ['started', 'picked_up', 'ongoing', 'in_progress', 'dropped', 'cancelled', 'expired-state', 'late']) {
    assert.equal(normalize({
      ...raw,
      status,
      otp: '0284'
    }).otp, '');
  }
});
test('never invent coordinates or a route', () => {
  for (const pos of [null, {
      lat: 95,
      lng: 8
    }, {
      lat: '',
      lng: 0
    }, {
      lng: 77
    }, {}]) {
    const trip = normalize({
      ...raw,
      riderLocation: pos
    });
    assert.equal(trip.pos, null);
    assert.deepEqual(trip.path, []);
  }
  assert.equal(normalize({
    status: 'unavailable'
  }), null);
  assert.equal(normalize(null), null);
});
test('only decode supplied geometry and reject malformed polylines', () => {
  const polyline = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  assert.deepEqual(normalize({
    ...raw,
    polyline
  }).path, [{
    lat: 38.5,
    lng: -120.2
  }, {
    lat: 40.7,
    lng: -120.95
  }, {
    lat: 43.252,
    lng: -126.453
  }]);
  assert.deepEqual(decode('???'), []);
  assert.deepEqual(decode('~~~~~~~'), []);
});
test('static profile paths are never fetched directly', async t => {
  const spy = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('unexpected')
  });
  const original = 'https://trk-api.rapido.bike/api/static/file/v1/test/image/demo.jpg?qos=3';
  assert.equal(await avatarURL(original, ''), '');
  assert.equal(await avatarURL(original, 'http://insecure.test'), '');
  assert.equal(await avatarURL('https://example.com/other.jpg', 'https://worker.test/'), '');
  assert.equal(spy.mock.callCount(), 0);
});
test('avatar resolver preserves the image query and never sends ride information', async t => {
  const signed = 'https://storage.googleapis.com/bucket/demo.jpg?signature=example';
  let calls = 0;
  const path = 'file/v1/demo/image/avatar.jpg?qos=3';
  const original = 'https://trk-api.rapido.bike/api/static/' + path;
  const site = 'https://site.example';
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls++;
    if (calls === 1) {
      assert.equal(url.origin, 'https://worker.example');
      assert.deepEqual([...url.searchParams], [
        ['u', path]
      ]);
      assert.equal(opts.credentials, 'omit');
      const res = await worker.fetch(new Request(url, {
        headers: {
          Origin: site
        }
      }), {
        SITE_ORIGIN: site
      });
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), site);
      return res;
    }
    assert.equal(url, original);
    assert.equal(opts.redirect, 'error');
    return Response.json({
      url: signed
    });
  });
  assert.equal(await avatarURL(original, 'https://worker.example/'), signed);
  assert.equal(calls, 2);
});
test('avatar worker restricts origin and target path', async () => {
  const env = {
    SITE_ORIGIN: 'https://app.test'
  };
  for (const p of ['../track/foo', 'https://external.test', '/a', 'a/%2e%2e/b', 'a/../b', 'a#frag']) assert.equal(imagePath(p), '');
  const req = new Request('https://worker.example/?u=../track/demo', {
    headers: {
      Origin: env.SITE_ORIGIN
    }
  });
  assert.equal((await worker.fetch(req, env)).status, 400);
  assert.equal((await worker.fetch(req, {
    SITE_ORIGIN: 'https://other.test'
  })).status, 403);
});
test('reject unrelated avatar hosts, preserve signed photo URLs', async () => {
  assert.equal(await avatarURL('https://example.org/bad.png'), '');
  assert.equal(await avatarURL('javascript:alert(1)'), '');
  const url = 'https://storage.googleapis.com/test/example.jpg?signature=example';
  assert.equal(await avatarURL(url), url);
});
test('marker follows a Rapido turn and finishes at the exact GPS point', () => {
  const a = {
      lat: 12.970,
      lng: 77.595
    },
    b = {
      lat: 12.970,
      lng: 77.596
    },
    c = {
      lat: 12.971,
      lng: 77.596
    };
  const at = motion(a, c, [a, b, c]);
  assert.deepEqual(at(0), a);
  assert.deepEqual(at(1), c);
  assert.ok(Math.abs(at(.5).lng - b.lng) < .00002 && Math.abs(at(.5).lat - b.lat) < .00002);
});