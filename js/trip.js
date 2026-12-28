export const API = 'https://trk-api.rapido.bike';
export const validID = value => typeof value === 'string' && /^[a-z0-9]{1,128}$/i.test(value);

export function parseID(raw) {
  const value = raw.trim();
  if (validID(value)) return value;
  const match = value.match(/(?:^|\s|[(<])(?:https?:\/\/)?trk\.rapido\.bike\/RAPIDO\/([a-z0-9]+)(?=[\s/?#.,)>!]|$)/i);
  if (validID(match?.[1])) return match[1];
  try {
    const url = new URL(value);
    if (url.origin === location.origin) {
      const id = new URLSearchParams(url.hash.slice(1)).get('id') || url.searchParams.get('id');
      if (validID(id)) return id;
    }
  } catch {}
  return '';
}

const str = x => ['string', 'number'].includes(typeof x) ? String(x).trim().slice(0, 600) : '';
export function point(v) {
  const a = v?.lat ?? v?.latitude,
    b = v?.lng ?? v?.longitude ?? v?.lon;
  if (!str(a) || !str(b) || Math.abs(+a) > 90 || Math.abs(+b) > 180 || !Number.isFinite(+a + +b)) return null;
  return {
    lat: +a,
    lng: +b
  };
}

export function decode(line) {
  if (!line || typeof line !== 'string' || line.length > 250000) return [];
  let index = 0,
    lat = 0,
    lng = 0;
  const path = [];

  function delta() {
    let n = 0,
      shift = 0;
    while (index < line.length && shift <= 30) {
      const part = line.charCodeAt(index++) - 63;
      if (part < 0 || part > 63) break;
      n += (part & 31) * 2 ** shift;
      if (part < 32) return n % 2 ? -(n + 1) / 2 : n / 2;
      shift += 5;
    }
    return NaN;
  }
  while (index < line.length) {
    lat += delta();
    lng += delta();
    const p = point({
      lat: lat / 1e5,
      lng: lng / 1e5
    });
    if (!p) return [];
    path.push(p);
  }
  return path;
}

export const titles = {
  pickup: 'Heading to pickup',
  arrived: 'At pickup',
  ride: 'Ride in progress',
  done: 'Ride completed',
  cancelled: 'Ride cancelled',
  waiting: 'Waiting for captain',
  unknown: 'Ride details'
};
const phases = {
  accepted: 'pickup',
  ontheway: 'pickup',
  arriving: 'pickup',
  assigned: 'pickup',
  enroute: 'pickup',
  arrived: 'arrived',
  reached: 'arrived',
  started: 'ride',
  ongoing: 'ride',
  inprogress: 'ride',
  pickedup: 'ride',
  picking: 'pickup',
  ontrip: 'ride',
  tripstarted: 'ride',
  dropped: 'done',
  completed: 'done',
  finished: 'done',
  ended: 'done',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  requested: 'waiting',
  searching: 'waiting',
  pending: 'waiting'
};

// The display name and the order code can differ, e.g. Cab XL / cab_suv.
const vehicles = {
  bike: {label: 'Bike', icon: 'motorbike'},
  auto: {label: 'Auto', icon: 'auto'},
  electric: {label: 'E-rickshaw', icon: 'e-rickshaw'},
  car: {label: 'Cab', icon: 'car'},
  xl: {label: 'Cab XL', icon: 'cab-xl'},
  other: {label: 'Ride', icon: 'navigation'}
};

function vehicleMode(value) {
  const type = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/^(?:e|electric)(?:rick|rik|auto)|^rickshaw(?:electric|ev)$/.test(type)) return 'electric';
  if (/^(?:cab|car)?(?:xl|suv|muv|mpv|6seater|7seater)/.test(type)) return 'xl';
  if (/auto|rick|riksha|tuktuk/.test(type)) return 'auto';
  if (/bike|scoot|motor/.test(type)) return 'bike';
  if (/cab|car|sedan|hatchback|taxi/.test(type)) return 'car';
  return 'other';
}

// ETA values are minutes supplied by Rapido. Zero is a valid value.
function minutes(value) {
  const match = str(value).match(/^(\d{1,4}(?:\.\d+)?)\s*(?:min(?:ute)?s?)?$/i);
  return match ? Number(match[1]) : null;
}

const timeZone = 'Asia/Kolkata';
const indiaClock = new Intl.DateTimeFormat('en-US', {timeZone, hour: 'numeric', minute: '2-digit', hour12: true});
const indiaDay = new Intl.DateTimeFormat('en-GB', {timeZone, day: 'numeric', month: 'short'});
const clockText = ms => indiaClock.format(ms).replace(/\s+/g, ' ');

// Anchor the countdown to the response, never to the ticking UI clock.
export function arrivalTime(received, eta) {
  if (!Number.isFinite(received) || !Number.isFinite(eta) || eta < 0) return '';
  const arrival = received + eta * 60000;
  const time = clockText(arrival);
  const day = indiaDay.format(arrival);
  return day === indiaDay.format(received) ? time : time + ' · ' + day;
}

// Rapido can supply just a local clock reading. Never attach the viewer's
// current date to it. Only absolute timestamps need conversion to India time.
function dropTime(value) {
  const raw = str(value);
  const clock = raw.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)?$/i);
  if (clock) {
    const hour = Number(clock[1]);
    if (clock[3] ? hour < 1 || hour > 12 : hour > 23) return null;
    const period = clock[3]?.toUpperCase() || (hour < 12 ? 'AM' : 'PM');
    return {time: (hour % 12 || 12) + ':' + clock[2] + ' ' + period, date: ''};
  }
  let ms;
  if (/^[1-9]\d{9}(?:\d{3})?$/.test(raw)) {
    ms = Number(raw) * (raw.length === 10 ? 1000 : 1);
  } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(raw)) {
    // Date.parse can roll an invalid day into the next month.
    const day = raw.slice(0, 10);
    const midnight = Date.parse(day + 'T00:00:00Z');
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) return null;
    ms = Date.parse(raw);
  }
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return {
    time: clockText(ms),
    date: new Date(ms).toLocaleDateString('en-GB', {timeZone, day: 'numeric', month: 'short', year: 'numeric'})
  };
}

export function normalize(raw) {
  const data = raw?.message?.data ?? raw?.data ?? raw;
  const status = str(data?.status).toLowerCase().replace(/[\s_-]/g, '');
  if (!status || ['unavailable', 'expired', 'invalid', 'error', 'notfound'].includes(status) ||
    raw.error || data.error || (!Object.hasOwn(phases, status) && !data.riderObj && !data.pickupLocation && !data.dropLocation)) return null;
  const phase = phases[status] || 'unknown';
  const rider = data.riderObj || {},
    info = rider.riderInfo || {};
  const display = str(data.serviceType?.service?.displayName || data.serviceType?.displayName || data.serviceType);
  const order = str(data.orderType);
  const named = vehicleMode(display), coded = vehicleMode(order);
  // A generic display name can have a more specific order code.
  const mode = named === 'other' || (named === 'auto' && coded === 'electric') ||
    (named === 'car' && coded === 'xl') ? coded : named;
  const vehicle = vehicles[mode];
  const service = mode === 'other' ? display || order || vehicle.label :
    named === mode && !display.includes('_') ? display : vehicle.label;
  const mobile = str(info.mobile).replace(/[\s()-]/g, '');
  return {
    phase,
    terminal: ['done', 'cancelled'].includes(phase),
    droppedAt: phase === 'done' ? dropTime(data.droppedAt) : null,
    mode,
    vehicleIcon: vehicle.icon,
    service,
    pickup: point(data.pickupLocation),
    drop: point(data.dropLocation),
    pos: point(data.riderLocation),
    from: str(data.pickupLocation?.address),
    to: str(data.dropLocation?.address),
    path: decode(data.polyline),
    name: str(info.name),
    photo: typeof info.profilePicture === 'string' ? info.profilePicture.trim().slice(0, 4096) : '',
    phone: /^\+?\d{7,15}$/.test(mobile) ? mobile : '',
    number: str(rider.vehicleObj?.number),
    rating: str(rider.avgRating),
    fare: str(data.pricing?.amount),
    payment: str(data.payment?.mode),
    code: str(data.uniqueId),
    eta: phase === 'ride' ? minutes(data.riderLocation?.eta) ?? minutes(data.eta) : phase === 'pickup' ? minutes(data.eta) ?? minutes(data.riderLocation?.eta) : null,
    otp: ['waiting', 'pickup', 'arrived'].includes(phase) ? str(data.otp) : ''
  };
}

// Project a GPS fix onto the nearest segment, including long segments
// between the sparse vertices in Rapido's route.
function nearestSegment(path, p, limit) {
  const scale = Math.cos(p.lat * Math.PI / 180);
  let match = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const x = (b.lng - a.lng) * scale, y = b.lat - a.lat;
    if (!x && !y) continue;
    const dx = (p.lng - a.lng) * scale, dy = p.lat - a.lat;
    const t = Math.max(0, Math.min(1, (dx * x + dy * y) / (x * x + y * y)));
    const error = 111320 * Math.hypot(dx - t * x, dy - t * y);
    if (error < limit) {
      limit = error;
      match = {i, t};
    }
  }
  return match;
}

export function remainingMetres({phase, pickup, drop, pos, path}) {
  const target = phase === 'ride' ? drop : phase === 'pickup' ? pickup : null;
  if (!target || !pos || path.length < 2) return null;

  // Only use a line that reaches the current stop. Allow for the road
  // ending a little way from the address pin and for reversed geometry.
  const first = metres(path[0], target), last = metres(path.at(-1), target);
  if (Math.min(first, last) > 120) return null;
  if (first < last) path = path.slice().reverse();
  const match = nearestSegment(path, pos, 80);
  if (!match) return null;
  const {i, t} = match;
  let left = (1 - t) * metres(path[i - 1], path[i]);
  for (let j = i + 1; j < path.length; j++) left += metres(path[j - 1], path[j]);
  return left;
}

export function distanceLabel(m) {
  if (!Number.isFinite(m) || m < 0) return '';
  if (m < 50) return '< 50 m left';
  if (m < 995) return '≈ ' + (Math.round(m / 10) * 10) + ' m left';
  return '≈ ' + (m / 1000).toFixed(1) + ' km left';
}

// Keep both GPS fixes exact. On a turn, pass through intervening Rapido
// vertices only if they are close enough to both fixes and form a short arc.
export function motion(start, end, path) {
  const scale = Math.cos(start.lat * Math.PI / 180);
  const distance = (a, b) => 111320 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * scale);
  const direct = distance(start, end);
  const interpolate = (a, b, t) => ({
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t
  });
  const straight = t => interpolate(start, end, t);
  if (!path || path.length < 2 || direct < 4 || direct > 800) return straight;

  const i = nearestSegment(path, start, 40)?.i ?? -1,
    j = nearestSegment(path, end, 40)?.i ?? -1;
  if (i < 0 || j <= i) return straight;
  const points = [start, ...path.slice(i, j), end],
    lengths = [0];
  for (let n = 1; n < points.length; n++) lengths.push(lengths[n - 1] + distance(points[n - 1], points[n]));
  const total = lengths.at(-1);
  if (total > direct * 2.5) return straight;
  return t => {
    if (t >= 1) return end;
    const d = total * t;
    let n = 1;
    while (n < points.length - 1 && lengths[n] <= d) n++;
    return interpolate(points[n - 1], points[n], (d - lengths[n - 1]) / (lengths[n] - lengths[n - 1] || 1));
  };
}

export function metres(a, b) {
  const scale = Math.cos((a.lat + b.lat) * Math.PI / 360);
  return 111320 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * scale);
}

// A live polyline can be just the remaining leg, or even the approach to pickup.
// Only keep geometry that reaches both stops, allowing for road snapping.
function fullPath(path, pickup, drop) {
  if (!pickup || !drop || path.length < 2) return null;
  const tolerance = Math.min(120, metres(pickup, drop) / 3);
  const near = (a, b) => metres(a, b) <= tolerance;
  if (near(path[0], pickup) && near(path.at(-1), drop)) return path;
  if (near(path[0], drop) && near(path.at(-1), pickup)) return path.slice().reverse();
  return null;
}

// Create one per tracking session. No coordinates are persisted or put in shares.
export function rideHistory() {
  const stops = {};
  let route = [], fixes = [];
  return trip => {
    for (const field of ['pickup', 'drop', 'from', 'to']) {
      if (trip[field]) stops[field] = trip[field];
    }
    if (trip.phase !== 'ride' && trip.phase !== 'done') return trip;
    const {pickup, drop} = stops;
    const complete = fullPath(trip.path, pickup, drop);
    if (trip.phase === 'ride') {
      if (complete) route = complete;
      if (trip.pos) {
        const gap = fixes.length ? metres(fixes.at(-1), trip.pos) : Infinity;
        if (gap > 300) fixes = [];
        if (gap >= 5) fixes.push(trip.pos);
      }
      return trip;
    }

    // Never substitute the final captain position for the destination.
    const recorded = fullPath(fixes, pickup, drop);
    const saved = fullPath(route, pickup, drop);
    const path = complete || recorded || saved || [];
    return {
      ...trip, ...stops, pos: null, path,
      routeLabel: complete ? 'Rapido route' : recorded ? 'Tracked positions' : saved ? 'Planned Rapido route' : ''
    };
  };
}

export function directionsURL({pickup, drop}) {
  if (!pickup || !drop) return '';
  return 'https://www.google.com/maps/dir/?' + new URLSearchParams({
    api: '1',
    origin: pickup.lat + ',' + pickup.lng,
    destination: drop.lat + ',' + drop.lng,
    travelmode: 'driving'
  });
}
